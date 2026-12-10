import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.exc import OperationalError, ProgrammingError

from app.database import BACKEND_DIR, SessionLocal, Settings, engine, get_db
from app.main import app
from app.models import BrowsingSignal, Company, ImportRecord, MatchReview, Order, Person, Product, ReviewDecisionAudit
from app.seed import run_seed


@pytest.fixture(scope="session")
def seeded_database():
    run_seed()


@pytest.fixture
def client(seeded_database):
    connection = engine.connect()
    transaction = connection.begin()
    test_sessions = sessionmaker(
        bind=connection,
        autoflush=False,
        autocommit=False,
        join_transaction_mode="create_savepoint",
    )

    def override_get_db():
        session = test_sessions()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)
        if transaction.is_active:
            transaction.rollback()
        connection.close()


def test_health_and_dashboard_return_live_postgres_metrics(client):
    health = client.get("/api/health")
    dashboard = client.get("/api/dashboard")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "database": "postgresql", "synthetic_data": True}
    assert dashboard.status_code == 200
    metrics = dashboard.json()["metrics"]
    assert metrics["companies"] >= 100
    assert metrics["orders"] > 0
    assert dashboard.json()["recent_activity"]


def test_dashboard_export_is_a_real_synthetic_json_attachment(client):
    response = client.get("/api/dashboard/export")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert "attachment" in response.headers["content-disposition"]
    assert response.json()["synthetic_data"] is True
    assert response.json()["dashboard"]["metrics"]["companies"] >= 100


def test_companies_search_filters_and_pagination(client):
    first_page = client.get("/api/companies", params={"limit": 1})
    first = first_page.json()["items"][0]
    search = client.get("/api/companies", params={"q": first["gstin"]})
    assert search.status_code == 200
    assert search.json()["total"] == 1
    assert search.json()["items"][0]["id"] == first["id"]

    page_a = client.get("/api/companies", params={"limit": 2, "offset": 0}).json()
    page_b = client.get("/api/companies", params={"limit": 2, "offset": 2}).json()
    assert page_a["total"] == page_b["total"] >= 100
    assert {row["id"] for row in page_a["items"]}.isdisjoint({row["id"] for row in page_b["items"]})


def test_invalid_filters_and_pagination_are_rejected(client):
    assert client.get("/api/companies?limit=101").status_code == 422
    assert client.get("/api/companies?pincode=abc").status_code == 422
    assert client.get("/api/companies?q=" + "x" * 161).status_code == 422
    assert client.get("/api/resolutions?status=unknown").status_code == 422
    assert client.get("/api/records?resolution_status=unknown").status_code == 422
    assert client.patch("/api/resolutions/1", json={"status": "merge_anyway"}).status_code == 422
    assert client.patch("/api/resolutions/2147483647", json={"status": "approved"}).status_code == 404


def ensure_pending_review(client):
    pending = client.get("/api/resolutions?status=pending&limit=100").json()
    if pending["items"]:
        return next(
            (item for item in pending["items"] if item["contradictions"]),
            pending["items"][0],
        )
    scan = client.post("/api/resolutions/scan?minimum_confidence=0.35")
    assert scan.status_code == 200
    pending = client.get("/api/resolutions?status=pending&limit=100").json()
    if not pending["items"]:
        pytest.fail("Resolution fixtures did not produce an isolated pending candidate")
    return next(
        (item for item in pending["items"] if item["contradictions"]),
        pending["items"][0],
    )


def test_health_reports_database_unavailable_without_leaking_configuration(seeded_database, caplog):
    def unavailable_db():
        raise OperationalError(
            "SELECT 1",
            {},
            RuntimeError(
                "offline postgresql://synapse:super/secret@127.0.0.1:5432/synapse password=secret"
            ),
        )

    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = unavailable_db
    try:
        with TestClient(app) as test_client:
            response = test_client.get("/api/health")
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous
    assert response.status_code == 503
    assert response.json() == {
        "detail": "Database operation failed. Inspect backend logs for diagnostic details."
    }
    assert "offline" in caplog.text
    assert "secret" not in caplog.text


def test_settings_load_backend_env_independent_of_working_directory():
    assert Settings.model_config["env_file"] == BACKEND_DIR / ".env"
    assert BACKEND_DIR.is_absolute()


def test_health_reports_missing_schema_with_initialization_command(client, monkeypatch, caplog):
    class EmptySchemaInspector:
        @staticmethod
        def get_table_names():
            return []

    monkeypatch.setattr("app.main.inspect", lambda _bind: EmptySchemaInspector())
    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {
        "detail": "SYNAPSE database schema is incomplete. Run `python -m app.seed` from the backend directory."
    }
    assert "companies" in caplog.text


def test_schema_error_is_not_reported_as_database_connectivity_failure(seeded_database, caplog):
    def schema_error_db():
        raise ProgrammingError(
            "SELECT companies.id FROM companies",
            {},
            RuntimeError('relation "companies" does not exist'),
        )

    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = schema_error_db
    try:
        with TestClient(app) as test_client:
            response = test_client.get("/api/health")
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous

    assert response.status_code == 500
    assert response.json() == {
        "detail": "Database query failed. Inspect backend logs for diagnostic details."
    }
    assert "relation" in caplog.text


def test_company_detail_includes_evidence_people_and_not_found_behavior(client):
    detail = client.get("/api/companies/1")
    missing = client.get("/api/companies/2147483647")
    assert detail.status_code == 200
    assert detail.json()["company"]["id"] == 1
    assert detail.json()["evidence"]
    assert detail.json()["people"]
    assert detail.json()["timeline"]
    assert all(item["classification"] == "Observed (synthetic)" for item in detail.json()["evidence"])
    assert missing.status_code == 404


def test_graph_uses_database_nodes_and_explainable_relationships(client):
    response = client.get("/api/graph?company_id=1")
    missing = client.get("/api/graph?company_id=2147483647")
    assert response.status_code == 200
    data = response.json()
    assert data["synthetic_data"] is True
    assert {"company", "location", "person", "order", "product"}.issubset({node["type"] for node in data["nodes"]})
    assert all(edge["source_record_id"] and edge["confidence"] is not None for edge in data["edges"])
    assert missing.status_code == 404


def test_territory_filters_and_formula_are_database_backed(client):
    response = client.get("/api/territories", params={"city": "Mumbai", "pincode": "400001"})
    assert response.status_code == 200
    data = response.json()
    assert data["total"] > 0
    assert all(row["city"] == "Mumbai" and row["pincode"] == "400001" for row in data["items"])
    assert "8%" in data["potential_formula"]
    assert data["synthetic_data"] is True


def test_leads_are_prospects_with_reference_evidence_and_rank_order(client):
    response = client.get("/api/leads?limit=5")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 16
    assert len(data["items"]) == 5
    assert all(item["is_prospect"] and item["reference_company"] and item["evidence"] for item in data["items"])
    assert all(item["source_record_id"].startswith("SYN-RAW-") for item in data["items"])
    assert all(item["reference_source_record_id"].startswith("SYN-RAW-") for item in data["items"])
    assert [item["score"] for item in data["items"]] == sorted(
        [item["score"] for item in data["items"]], reverse=True
    )
    for item in data["items"]:
        breakdown = item["score_breakdown"]
        assert breakdown["negative_adjustments"] == 0.0
        uncapped = round(
            breakdown["profile_similarity_contribution"]
            + breakdown["positive_adjustments"],
            4,
        )
        assert breakdown["uncapped_score"] == uncapped
        assert breakdown["final_bounded_score"] == round(min(0.94, uncapped), 4)
        assert item["limiting_factors"]
        assert all(
            factor["type"] in {
                "negative_evidence",
                "partial_evidence",
                "missing_information",
                "no_additional_contribution",
                "bounded_adjustment",
            }
            for factor in item["limiting_factors"]
        )
    assert "not a trained probability" in data["score_explanation"]


def test_predictions_explain_peer_and_observed_signals(client):
    response = client.get("/api/predictions/1")
    missing = client.get("/api/predictions/2147483647")
    assert response.status_code == 200
    data = response.json()
    assert data["synthetic_data"] is True
    assert "not a trained probability" in data["notice"]
    assert all(item["score_label"] and item["evidence"] for item in data["items"])
    assert all(
        any("Supporting record SYN-" in item for item in prediction["evidence"])
        for prediction in data["items"]
    )
    assert missing.status_code == 404


def test_imported_records_are_searchable_and_paginated(client):
    response = client.get("/api/records?limit=10")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] >= 100
    assert len(data["items"]) == 10
    assert data["items"][0]["source_record_id"].startswith("SYN-RAW-")
    result = client.get("/api/records", params={"q": data["items"][0]["company_name"]})
    assert result.json()["total"] > 0
    assert result.json()["items"][0]["payload"]["name"] == result.json()["items"][0]["company_name"]


def test_resolutions_and_audit_endpoints_have_consistent_pagination(client):
    pending = client.get("/api/resolutions?status=pending").json()
    all_reviews = client.get("/api/resolutions?status=all&limit=5").json()
    audit = client.get("/api/review-audit").json()
    assert pending["total"] >= 0
    assert pending["count"] == len(pending["items"])
    assert all(
        item["left"].get("source_record_id")
        and item["right"].get("source_record_id")
        for item in pending["items"]
    )
    assert all(item["created_at"] for item in pending["items"])
    assert all_reviews["total"] >= pending["total"]
    assert len(all_reviews["items"]) == min(5, all_reviews["total"])
    assert audit["count"] == len(audit["items"])
    assert audit["count"] <= audit["total"]


def test_candidate_scan_never_merges_without_review(client):
    before_pending = client.get("/api/resolutions?status=pending&limit=1").json()["total"]
    response = client.post("/api/resolutions/scan?minimum_confidence=0.35")
    assert response.status_code == 200
    assert response.json()["candidates_evaluated"] >= 1
    assert response.json()["created"] >= 0
    assert response.json()["pending"] == before_pending + response.json()["created"]
    assert response.json()["auto_merged"] == 0
    assert "human review" in response.json()["notice"]


def test_review_approval_requires_conflict_acknowledgement_and_writes_audit(client):
    review = ensure_pending_review(client)
    assert review["contradictions"]
    before_audit = client.get("/api/review-audit").json()["total"]
    rejected_attempt = client.patch(f"/api/resolutions/{review['id']}", json={"status": "approved"})
    assert rejected_attempt.status_code == 409

    approved = client.patch(
        f"/api/resolutions/{review['id']}",
        json={"status": "approved", "acknowledge_conflicts": True, "reason": "Confirmed during demo review"},
    )
    assert approved.status_code == 200
    assert approved.json()["identity_group"] == review["left"]["identity_group"]

    audit = client.get("/api/review-audit").json()
    assert audit["total"] == before_audit + 1
    latest_audit = audit["items"][0]
    assert latest_audit["decision"] == "approved"
    assert latest_audit["reason"] == "Confirmed during demo review"
    immutable = client.patch(f"/api/resolutions/{review['id']}", json={"status": "rejected"})
    assert immutable.status_code == 409
    repeated = client.patch(
        f"/api/resolutions/{review['id']}",
        json={"status": "approved", "acknowledge_conflicts": True},
    )
    assert repeated.status_code == 200
    assert repeated.json()["unchanged"] is True


def test_rejection_keeps_identity_groups_separate(client):
    review = ensure_pending_review(client)
    before_audit = client.get("/api/review-audit").json()["total"]
    rejected = client.patch(f"/api/resolutions/{review['id']}", json={"status": "rejected"})
    assert rejected.status_code == 200
    assert review["left"]["identity_group"] != review["right"]["identity_group"]
    assert rejected.json()["identity_group"] == review["right"]["identity_group"]
    assert client.get("/api/review-audit").json()["total"] == before_audit + 1


def test_seed_rerun_is_idempotent_and_database_foreign_keys_exist(seeded_database):
    with SessionLocal() as db:
        before = {
            "companies": db.scalar(select(func.count(Company.id))),
            "orders": db.scalar(select(func.count(Order.id))),
            "products": db.scalar(select(func.count(Product.id))),
            "people": db.scalar(select(func.count(Person.id))),
            "signals": db.scalar(select(func.count(BrowsingSignal.id))),
            "imports": db.scalar(select(func.count(ImportRecord.id))),
            "reviews": db.scalar(select(func.count(MatchReview.id))),
        }
    run_seed()
    with SessionLocal() as db:
        after = {
            "companies": db.scalar(select(func.count(Company.id))),
            "orders": db.scalar(select(func.count(Order.id))),
            "products": db.scalar(select(func.count(Product.id))),
            "people": db.scalar(select(func.count(Person.id))),
            "signals": db.scalar(select(func.count(BrowsingSignal.id))),
            "imports": db.scalar(select(func.count(ImportRecord.id))),
            "reviews": db.scalar(select(func.count(MatchReview.id))),
        }
    assert before == after
    assert {key: value for key, value in before.items() if key != "reviews"} == {
        "companies": 124,
        "orders": 343,
        "products": 12,
        "people": 124,
        "signals": 125,
        "imports": 124,
    }
    assert before["reviews"] in {20, 21}
    foreign_keys = {
        "people": inspect(engine).get_foreign_keys("people"),
        "import_records": inspect(engine).get_foreign_keys("import_records"),
        "browsing_signals": inspect(engine).get_foreign_keys("browsing_signals"),
        "review_decision_audits": inspect(engine).get_foreign_keys("review_decision_audits"),
    }
    assert all(foreign_keys.values())


def test_apex_demo_journey_scans_reviews_and_consolidates_real_records(client):
    scenario = client.get("/api/demo/scenario")
    assert scenario.status_code == 200
    data = scenario.json()
    customer_id = data["customer"]["id"]
    fragment_id = data["fragment_records"][1]["id"]
    distinct_id = data["similar_but_distinct_company"]["id"]
    prospect_id = data["prospect"]["id"]
    assert data["dataset_label"] == "Demo Dataset"
    assert len(data["fragment_records"]) == 2

    company_search = client.get("/api/companies", params={"q": "Apex Robotics", "limit": 20}).json()
    assert {row["id"] for row in company_search["items"]} >= {
        customer_id, fragment_id, distinct_id,
    }

    lead_data = client.get(
        "/api/leads",
        params={"reference_company_id": customer_id, "limit": 100},
    ).json()
    lead = next(item for item in lead_data["items"] if item["id"] == prospect_id)
    assert lead["reference_company_id"] == customer_id
    assert lead["score"] >= 0.9
    assert lead["evidence"]

    predictions = client.get(f"/api/predictions/{customer_id}").json()
    logistics_recommendation = next(
        item for item in predictions["items"] if item["product"] == "Warehouse scanner"
    )
    assert "SYN-DEMO-APEX-BROWSE-001" in logistics_recommendation["evidence"]

    scan = client.post("/api/resolutions/scan")
    assert scan.status_code == 200
    reviews = client.get("/api/resolutions?status=pending&limit=100").json()["items"]
    apex_review = next(
        item for item in reviews
        if {item["left"]["id"], item["right"]["id"]} == {customer_id, fragment_id}
    )
    assert apex_review["confidence"] <= 0.3
    assert {"GSTIN values differ", "Phone numbers differ"}.issubset(apex_review["contradictions"])
    assert not any(
        distinct_id in {item["left"]["id"], item["right"]["id"]}
        and ({customer_id, fragment_id} & {item["left"]["id"], item["right"]["id"]})
        for item in reviews
    )

    before = client.get(f"/api/companies/{customer_id}").json()
    assert before["identity_summary"]["record_count"] == 1
    assert len(before["orders"]) == 2
    assert client.patch(
        f"/api/resolutions/{apex_review['id']}",
        json={
            "status": "approved",
            "acknowledge_conflicts": True,
            "reason": "Synthetic demo review confirms a shared business identity",
        },
    ).status_code == 200

    after = client.get(f"/api/companies/{customer_id}").json()
    assert after["identity_summary"]["record_count"] == 2
    assert len(after["orders"]) == 3
    assert {record["id"] for record in after["identity_records"]} == {customer_id, fragment_id}
    assert any(item["type"] == "registry_identifier" and item["contradictions"] for item in after["evidence"])

    graph = client.get(f"/api/graph?company_id={customer_id}").json()
    assert graph["identity_record_count"] == 2
    assert sum(node["type"] == "company" for node in graph["nodes"]) == 2
    assert any(edge["label"] == "same resolved identity" for edge in graph["edges"])
    identity_edge = next(edge for edge in graph["edges"] if edge["label"] == "same resolved identity")
    assert identity_edge["confidence_type"] == "rule_based_heuristic"
