from collections import Counter
from datetime import datetime, timedelta
import logging
import re
from typing import Literal

import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Path, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sklearn.feature_extraction import DictVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import func, inspect, literal_column, or_, select, text, update
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.orm import Session, aliased

from app.database import Base, get_db, settings
from app.models import (
    BrowsingSignal,
    Company,
    Evidence,
    ImportRecord,
    Interaction,
    MatchReview,
    Order,
    Person,
    Product,
    ReviewDecisionAudit,
)
from app.resolution import find_candidate_matches
from app.schemas import ReviewDecision

logger = logging.getLogger(__name__)
_DATABASE_URL_CREDENTIALS = re.compile(
    r"(?i)((?:postgres(?:ql)?)(?:\+\w+)?://[^:/\s]+:)[^@\s]+(@)"
)
_PASSWORD_ASSIGNMENT = re.compile(
    r"""(?i)\b(password|passwd|pwd)\s*=\s*("[^"]*"|'[^']*'|[^\s,;]+)"""
)

app = FastAPI(title="SYNAPSE Intelligence API", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["GET", "PATCH", "POST"],
    allow_headers=["Content-Type"],
)


def _log_database_error(request, error: SQLAlchemyError) -> None:
    cause = getattr(error, "orig", error)
    message = str(cause)
    message = _DATABASE_URL_CREDENTIALS.sub(r"\1[REDACTED]\2", message)
    message = _PASSWORD_ASSIGNMENT.sub(r"\1=[REDACTED]", message)
    logger.error(
        "Database error handling %s %s (%s): %s",
        request.method,
        request.url.path,
        type(cause).__name__,
        message[:1000],
    )


@app.exception_handler(OperationalError)
async def database_operational_error_handler(request, exc: OperationalError):
    _log_database_error(request, exc)
    return JSONResponse(
        status_code=503,
        content={"detail": "Database operation failed. Inspect backend logs for diagnostic details."},
    )


@app.exception_handler(SQLAlchemyError)
async def database_query_error_handler(request, exc: SQLAlchemyError):
    _log_database_error(request, exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Database query failed. Inspect backend logs for diagnostic details."},
    )


def _contains(column, value: str):
    escaped = value.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return column.ilike(f"%{escaped}%", escape="\\")


def _company_filters(
    q: str = "",
    city: str = "",
    district: str = "",
    pincode: str = "",
    industry: str = "",
    prospects: bool | None = None,
) -> list:
    filters = []
    if q.strip():
        filters.append(or_(
            _contains(Company.name, q),
            _contains(Company.gstin, q),
            _contains(Company.email, q),
            _contains(Company.phone, q),
        ))
    for column, value in (
        (Company.city, city),
        (Company.district, district),
        (Company.pincode, pincode),
        (Company.industry, industry),
    ):
        if value.strip():
            filters.append(_contains(column, value))
    if prospects is not None:
        filters.append(Company.is_prospect.is_(prospects))
    return filters


def company_record(company: Company) -> dict:
    return {
        "id": company.id,
        "name": company.name,
        "industry": company.industry,
        "city": company.city,
        "district": company.district,
        "pincode": company.pincode,
        "annual_revenue": company.annual_revenue,
        "is_prospect": company.is_prospect,
        "gstin": company.gstin,
        "email": company.email,
        "phone": company.phone,
        "address": company.address,
        "source": company.source,
        "dataset_label": "Demo Dataset" if company.source.startswith("Synthetic demo scenario -") else "Synthetic Dataset",
        "identity_group": company.identity_group,
        "updated_at": company.updated_at.isoformat(),
    }


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    existing_tables = set(inspect(db.get_bind()).get_table_names())
    missing_tables = sorted(set(Base.metadata.tables) - existing_tables)
    if missing_tables:
        logger.error("SYNAPSE database schema is missing required tables: %s", ", ".join(missing_tables))
        raise HTTPException(
            status_code=503,
            detail="SYNAPSE database schema is incomplete. Run `python -m app.seed` from the backend directory.",
        )
    return {"status": "ok", "database": "postgresql", "synthetic_data": True}


@app.get("/api/dashboard")
def dashboard(db: Session = Depends(get_db)):
    total = db.scalar(select(func.count(Company.id))) or 0
    identities = db.scalar(select(func.count(func.distinct(Company.identity_group)))) or 0
    pending = db.scalar(select(func.count(MatchReview.id)).where(MatchReview.status == "pending")) or 0
    leads = db.scalar(select(func.count(Company.id)).where(Company.is_prospect.is_(True))) or 0
    orders_total = db.scalar(select(func.count(Order.id))) or 0
    industry_rows = db.execute(
        select(Company.industry, func.count(Company.id))
        .where(Company.is_prospect.is_(False))
        .group_by(Company.industry)
        .order_by(func.count(Company.id).desc())
    ).all()
    activity_rows = db.execute(
        select(Interaction, Company).join(Company)
        .order_by(Interaction.occurred_at.desc()).limit(7)
    ).all()
    latest_order = db.scalar(select(func.max(Order.ordered_at)))
    revenue_cutoff = latest_order - timedelta(days=365) if latest_order else None
    month_bucket = func.date_trunc(literal_column("'month'"), Order.ordered_at)
    revenue_query = select(month_bucket.label("month"), func.sum(Order.total))
    if revenue_cutoff:
        revenue_query = revenue_query.where(Order.ordered_at >= revenue_cutoff)
    revenue_rows = db.execute(
        revenue_query.group_by(month_bucket).order_by(month_bucket)
    ).all()
    return {
        "metrics": {
            "companies": total,
            "resolved_identities": identities,
            "potential_duplicates": pending,
            "leads_discovered": leads,
            "orders": orders_total,
        },
        "segments": [{"name": name, "value": count} for name, count in industry_rows],
        "revenue_trend": [
            {"month": month.strftime("%b %y"), "revenue": round(float(amount or 0))}
            for month, amount in revenue_rows
        ],
        "recent_activity": [
            {
                "id": event.id,
                "company": company.name,
                "city": company.city,
                "event": event.event_type,
                "detail": event.detail,
                "date": event.occurred_at.isoformat(),
                "source_record_id": event.source_record_id,
            }
            for event, company in activity_rows
        ],
        "synthetic_data": True,
    }


@app.get("/api/dashboard/export")
def export_dashboard(db: Session = Depends(get_db)):
    snapshot = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "synthetic_data": True,
        "dashboard": dashboard(db),
    }
    return JSONResponse(
        content=snapshot,
        headers={"Content-Disposition": 'attachment; filename="synapse-dashboard-snapshot.json"'},
    )


@app.get("/api/demo/scenario")
def demo_scenario(db: Session = Depends(get_db)):
    scenario_records = db.scalars(
        select(Company)
        .where(Company.source == "Synthetic demo scenario - Apex Robotics")
        .order_by(Company.id)
    ).all()
    by_name = {company.name: company for company in scenario_records}
    required = (
        "Apex Robotics Pvt Ltd",
        "Apex Robotics Private Limited",
        "Apex Robotics Components Pvt Ltd",
        "Apex Industrial Automation Pvt Ltd",
    )
    if any(name not in by_name for name in required):
        raise HTTPException(status_code=503, detail="Apex Robotics demo dataset is not seeded.")

    customer, fragment, distinct_company, prospect = (by_name[name] for name in required)
    left_id, right_id = sorted((customer.id, fragment.id))
    review = db.scalar(
        select(MatchReview).where(
            MatchReview.left_company_id == left_id,
            MatchReview.right_company_id == right_id,
        ).order_by(MatchReview.id.desc())
    )
    return {
        "dataset_label": "Demo Dataset",
        "scenario": "Apex Robotics identity-resolution journey",
        "customer": company_record(customer),
        "fragment_records": [company_record(customer), company_record(fragment)],
        "similar_but_distinct_company": company_record(distinct_company),
        "prospect": company_record(prospect),
        "review": (
            {
                "id": review.id,
                "status": review.status,
                "confidence": review.confidence,
                "contradictions": review.contradictions,
            }
            if review
            else None
        ),
        "synthetic_data": True,
    }


@app.get("/api/companies")
def companies(
    q: str = Query(default="", max_length=160),
    city: str = Query(default="", max_length=80),
    district: str = Query(default="", max_length=80),
    pincode: str = Query(default="", max_length=6, pattern=r"^\d{0,6}$"),
    industry: str = Query(default="", max_length=80),
    prospects: bool | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
):
    filters = _company_filters(q, city, district, pincode, industry, prospects)
    total = db.scalar(select(func.count(Company.id)).where(*filters)) or 0
    records = db.scalars(
        select(Company).where(*filters).order_by(Company.name, Company.id).limit(limit).offset(offset)
    ).all()
    return {
        "items": [company_record(item) for item in records],
        "count": len(records),
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.get("/api/companies/{company_id}")
def company_detail(company_id: int = Path(gt=0), db: Session = Depends(get_db)):
    company = db.get(Company, company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    identity_companies = db.scalars(
        select(Company)
        .where(Company.identity_group == company.identity_group)
        .order_by(Company.id)
    ).all()
    identity_company_ids = [item.id for item in identity_companies]
    companies_by_id = {item.id: item for item in identity_companies}
    orders = db.execute(
        select(Order, Product).join(Product).where(Order.company_id.in_(identity_company_ids))
        .order_by(Order.ordered_at.desc()).limit(20)
    ).all()
    activity = db.scalars(
        select(Interaction).where(Interaction.company_id.in_(identity_company_ids))
        .order_by(Interaction.occurred_at.desc()).limit(20)
    ).all()
    people = db.scalars(
        select(Person).where(Person.company_id.in_(identity_company_ids)).order_by(Person.full_name)
    ).all()
    browsing_signals = db.execute(
        select(BrowsingSignal, Product).join(Product)
        .where(BrowsingSignal.company_id.in_(identity_company_ids))
        .order_by(BrowsingSignal.observed_at.desc()).limit(20)
    ).all()
    evidence = db.scalars(
        select(Evidence).where(Evidence.company_id.in_(identity_company_ids))
        .order_by(Evidence.observed_at.desc(), Evidence.id.desc())
    ).all()
    reviews = db.scalars(
        select(MatchReview).where(
            or_(
                MatchReview.left_company_id.in_(identity_company_ids),
                MatchReview.right_company_id.in_(identity_company_ids),
            )
        ).order_by(MatchReview.created_at.desc())
    ).all()
    review_ids = [review.id for review in reviews]
    audit_rows = db.scalars(
        select(ReviewDecisionAudit).where(ReviewDecisionAudit.review_id.in_(review_ids))
        .order_by(ReviewDecisionAudit.created_at.desc())
    ).all() if review_ids else []
    audits_by_review: dict[int, list[ReviewDecisionAudit]] = {}
    for audit in audit_rows:
        audits_by_review.setdefault(audit.review_id, []).append(audit)

    recommendations = _recommendations(company, db)
    timeline = [
        {
            "kind": "Customer activity",
            "detail": item.detail,
            "source": "Synthetic web interaction",
            "source_record_id": item.source_record_id,
            "occurred_at": item.occurred_at.isoformat(),
            "classification": "Observed (synthetic)",
        }
        for item in activity
    ]
    timeline.extend(
        {
            "kind": f"Product {signal.signal_type}",
            "detail": product.name,
            "source": signal.source,
            "source_record_id": signal.source_record_id,
            "occurred_at": signal.observed_at.isoformat(),
            "classification": "Observed (synthetic)",
        }
        for signal, product in browsing_signals
    )
    timeline.extend(
        {
            "kind": "Order placed",
            "detail": f"{product.name} · ₹{order.total:,.0f}",
            "source": "Synthetic invoice ledger",
            "source_record_id": order.source_record_id,
            "occurred_at": order.ordered_at.isoformat(),
            "classification": "Observed (synthetic)",
        }
        for order, product in orders
    )
    timeline.extend(
        {
            "kind": f"{item.evidence_type.replace('_', ' ').title()} observed",
            "detail": item.value,
            "source": item.source,
            "source_record_id": item.source_record_id,
            "occurred_at": item.observed_at.isoformat(),
            "updated_at": item.updated_at.isoformat(),
            "classification": "Observed (synthetic)",
        }
        for item in evidence
    )
    timeline.extend(
        {
            "kind": f"Identity resolution {review.status}",
            "detail": "Candidate match reviewed" if review.status != "pending" else "Candidate match awaits human review",
            "source": "SYNAPSE entity resolution",
            "source_record_id": f"SYN-MATCH-{review.id:04d}",
            "occurred_at": (review.reviewed_at or review.created_at).isoformat(),
            "classification": "Inferred",
        }
        for review in reviews
    )
    timeline.extend(
        {
            "kind": f"Review decision {audit.decision}",
            "detail": audit.reason or "Human review decision recorded",
            "source": f"Review audit · {audit.reviewer}",
            "source_record_id": f"SYN-REVIEW-AUDIT-{audit.id:04d}",
            "occurred_at": audit.created_at.isoformat(),
            "classification": "Human decision",
        }
        for audit in audit_rows
    )
    timeline.sort(key=lambda item: item["occurred_at"], reverse=True)

    review_company_ids = {
        company_id
        for review in reviews
        for company_id in (review.left_company_id, review.right_company_id)
    }
    other_companies = {
        item.id: item
        for item in db.scalars(select(Company).where(Company.id.in_(review_company_ids))).all()
    } if review_company_ids else {}
    identity_conflicts = []
    for review in reviews:
        left_company = other_companies.get(review.left_company_id)
        right_company = other_companies.get(review.right_company_id)
        identity_conflicts.append({
            "review_id": review.id,
            "status": review.status,
            "confidence": review.confidence,
            "left_company": company_record(left_company) if left_company else None,
            "right_company": company_record(right_company) if right_company else None,
            "contradictions": review.contradictions,
            "decisions": [
                {"decision": row.decision, "reviewer": row.reviewer, "reason": row.reason,
                 "created_at": row.created_at.isoformat()}
                for row in audits_by_review.get(review.id, [])
            ],
        })

    return {
        "company": company_record(company),
        "identity_summary": {
            "record_count": len(identity_companies),
            "annual_revenue_fields_total": sum(item.annual_revenue for item in identity_companies),
            "locations": sorted({f"{item.city}, {item.pincode}" for item in identity_companies}),
            "resolved": len(identity_companies) > 1,
        },
        "identity_records": [company_record(item) for item in identity_companies],
        "orders": [
            {
                "id": order.id,
                "company_id": order.company_id,
                "company_name": companies_by_id.get(order.company_id, company).name,
                "product": product.name,
                "category": product.category,
                "quantity": order.quantity,
                "total": order.total,
                "status": order.status,
                "ordered_at": order.ordered_at.isoformat(),
                "source_record_id": order.source_record_id,
            }
            for order, product in orders
        ],
        "activity": [
            {"event_type": item.event_type, "detail": item.detail,
             "occurred_at": item.occurred_at.isoformat(), "source_record_id": item.source_record_id}
            for item in activity
        ],
        "people": [
            {
                "id": person.id,
                "company_id": person.company_id,
                "company_name": companies_by_id.get(person.company_id, company).name,
                "name": person.full_name,
                "title": person.job_title,
                "email": person.email,
                "phone": person.phone,
                "source": person.source,
                "source_record_id": person.source_record_id,
                "confidence": person.confidence,
                "observed_at": person.observed_at.isoformat(),
            }
            for person in people
        ],
        "evidence": [
            {
                "company_id": item.company_id,
                "company_name": companies_by_id.get(item.company_id, company).name,
                "type": item.evidence_type,
                "value": item.value,
                "source": item.source,
                "source_record_id": item.source_record_id,
                "confidence": item.confidence,
                "observed_at": item.observed_at.isoformat(),
                "updated_at": item.updated_at.isoformat(),
                "contradictions": item.contradictions,
                "classification": "Observed (synthetic)",
            }
            for item in evidence
        ],
        "identity_conflicts": identity_conflicts,
        "timeline": timeline[:40],
        "recommendations": recommendations,
    }


def _recommendations(company: Company, db: Session) -> list[dict]:
    identity_company_ids = db.scalars(
        select(Company.id).where(Company.identity_group == company.identity_group)
    ).all()
    bought = set(db.scalars(
        select(Product.category).join(Order).where(Order.company_id.in_(identity_company_ids))
    ).all())
    peer_rows = db.execute(
        select(Company.id, Product.category, Order.source_record_id)
        .join(Order, Order.company_id == Company.id)
        .join(Product, Product.id == Order.product_id)
        .where(
            Company.industry == company.industry,
            Company.id.not_in(identity_company_ids),
            Company.is_prospect.is_(False),
        )
    ).all()
    if not peer_rows:
        return []
    peer_accounts = {row[0] for row in peer_rows}
    peer_total = len(peer_accounts)
    category_companies: dict[str, set[int]] = {}
    category_sources: dict[str, list[str]] = {}
    for peer_id, category, source_id in peer_rows:
        category_companies.setdefault(category, set()).add(peer_id)
        category_sources.setdefault(category, []).append(source_id)

    interest_rows = db.execute(
        select(BrowsingSignal, Product)
        .join(Product)
        .where(
            BrowsingSignal.company_id.in_(identity_company_ids),
            BrowsingSignal.observed_at >= datetime.utcnow() - timedelta(days=365),
        )
        .order_by(BrowsingSignal.observed_at.desc())
    ).all()
    interest_by_category: Counter[str] = Counter(product.category for _, product in interest_rows)
    interest_sources: dict[str, list[str]] = {}
    interested_products: dict[str, Product] = {}
    for signal, product in interest_rows:
        interest_sources.setdefault(product.category, []).append(signal.source_record_id)
        interested_products.setdefault(product.category, product)
    products_by_category: dict[str, Product] = {}
    for product in db.scalars(select(Product).order_by(Product.id)).all():
        products_by_category.setdefault(product.category, product)

    suggestions = []
    for category, customer_ids in sorted(
        category_companies.items(),
        key=lambda item: (len(item[1]) / max(peer_total, 1), interest_by_category[item[0]]),
        reverse=True,
    ):
        if category in bought:
            continue
        product = interested_products.get(category) or products_by_category.get(category)
        if not product:
            continue
        peer_affinity = len(customer_ids) / max(peer_total, 1)
        interest_count = interest_by_category[category]
        ranking_score = min(0.99, peer_affinity * 0.85 + min(0.15, interest_count * 0.05))
        evidence = [
            f"{len(customer_ids)} of {peer_total} same-industry customer accounts purchased in this category"
        ]
        if interest_count:
            evidence.append(f"{interest_count} observed synthetic product-interest event(s) for this company")
        evidence.extend(f"Supporting record {source_id}" for source_id in category_sources.get(category, [])[:2])
        evidence.extend(interest_sources.get(category, [])[:2])
        reason = (
            f"Peer purchase affinity is {len(customer_ids)}/{peer_total} accounts"
            + (f"; this account also has {interest_count} observed interaction(s) in the category." if interest_count else ".")
        )
        suggestions.append({
            "product": product.name,
            "category": category,
            "reason": reason,
            "score": round(ranking_score, 2),
            "score_label": "Rule-based affinity ranking; not a probability",
            "peer_accounts": len(customer_ids),
            "peer_total": peer_total,
            "interest_events": interest_count,
            "evidence": evidence,
            "classification": "Predicted",
        })
        if len(suggestions) == 3:
            break
    return suggestions


@app.get("/api/graph")
def graph(company_id: int | None = Query(default=None, ge=1), db: Session = Depends(get_db)):
    if company_id is None:
        company_id = db.scalar(
            select(Company.id).where(Company.is_prospect.is_(False)).order_by(Company.id).limit(1)
        )
    company = db.get(Company, company_id) if company_id else None
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    identity_companies = db.scalars(
        select(Company).where(Company.identity_group == company.identity_group).order_by(Company.id)
    ).all()
    identity_company_ids = [item.id for item in identity_companies]
    evidence_rows = db.scalars(
        select(Evidence)
        .where(Evidence.company_id.in_(identity_company_ids))
        .order_by(Evidence.observed_at.desc())
    ).all()
    evidence_by_company_type: dict[tuple[int, str], Evidence] = {}
    for evidence in evidence_rows:
        evidence_by_company_type.setdefault((evidence.company_id, evidence.evidence_type), evidence)

    nodes: list[dict] = []
    edges: list[dict] = []
    for member in identity_companies:
        registry_evidence = evidence_by_company_type.get((member.id, "registry_identifier"))
        member_node_id = f"company-{member.id}"
        nodes.append({
            "id": member_node_id,
            "type": "company",
            "label": member.name,
            "description": f"{member.industry} · {member.city}",
            "confidence": registry_evidence.confidence if registry_evidence else None,
            "source": member.source,
            "source_record_id": f"SYN-RAW-{member.id:04d}",
            "details": company_record(member),
        })
        if member.id != company.id:
            approved_review = db.scalar(
                select(MatchReview)
                .where(
                    MatchReview.status == "approved",
                    or_(
                        (
                            MatchReview.left_company_id == company.id
                        ) & (
                            MatchReview.right_company_id == member.id
                        ),
                        (
                            MatchReview.left_company_id == member.id
                        ) & (
                            MatchReview.right_company_id == company.id
                        ),
                    ),
                )
                .order_by(MatchReview.id.desc())
                .limit(1)
            )
            edges.append({
                "id": f"edge-identity-{company.id}-{member.id}",
                "source": f"company-{company.id}",
                "target": member_node_id,
                "label": "same resolved identity",
                "confidence": approved_review.confidence if approved_review else None,
                "confidence_type": "rule_based_heuristic" if approved_review else None,
                "source_record_id": f"SYN-MATCH-{approved_review.id:04d}" if approved_review else None,
                "evidence": (
                    "Human-approved identity resolution"
                    if approved_review
                    else "Shared identity group"
                ),
            })

        location_evidence = evidence_by_company_type.get((member.id, "location"))
        location_id = f"location-{member.id}"
        nodes.append({
            "id": location_id,
            "type": "location",
            "label": f"{member.city} · {member.pincode}",
            "description": member.address,
            "confidence": location_evidence.confidence if location_evidence else None,
            "source": location_evidence.source if location_evidence else "Unknown",
            "source_record_id": location_evidence.source_record_id if location_evidence else None,
            "details": {
                "city": member.city,
                "district": member.district,
                "pincode": member.pincode,
                "address": member.address,
            },
        })
        edges.append({
            "id": f"edge-{member.id}-location",
            "source": f"company-{member.id}",
            "target": location_id,
            "label": "registered at",
            "confidence": location_evidence.confidence if location_evidence else None,
            "source_record_id": location_evidence.source_record_id if location_evidence else None,
            "evidence": location_evidence.value if location_evidence else "No location evidence available",
        })

    people = db.scalars(
        select(Person).where(Person.company_id.in_(identity_company_ids)).order_by(Person.id).limit(40)
    ).all()
    for person in people:
        person_id = f"person-{person.id}"
        nodes.append({
            "id": person_id,
            "type": "person",
            "label": person.full_name,
            "description": person.job_title,
            "confidence": person.confidence,
            "source": person.source,
            "source_record_id": person.source_record_id,
            "details": {"email": person.email, "phone": person.phone, "title": person.job_title},
        })
        edges.append({
            "id": f"edge-company-person-{person.id}",
            "source": f"company-{person.company_id}",
            "target": person_id,
            "label": "contact",
            "confidence": person.confidence,
            "source_record_id": person.source_record_id,
            "evidence": f"Contact record · {person.source_record_id}",
        })

    orders = db.execute(
        select(Order, Product)
        .join(Product)
        .where(Order.company_id.in_(identity_company_ids))
        .order_by(Order.ordered_at.desc())
        .limit(30)
    ).all()
    companies_by_id = {item.id: item for item in identity_companies}
    seen_products: set[int] = set()
    for order, product in orders:
        order_id, product_id = f"order-{order.id}", f"product-{product.id}"
        nodes.append({
            "id": order_id,
            "type": "order",
            "label": f"Order #{order.id}",
            "description": f"₹{order.total:,.0f} · {order.status}",
            "confidence": 0.99,
            "source": "Synthetic invoice ledger",
            "source_record_id": order.source_record_id,
            "details": {
                "ordered_at": order.ordered_at.isoformat(),
                "total": order.total,
                "quantity": order.quantity,
                "status": order.status,
                "source_company": companies_by_id[order.company_id].name,
            },
        })
        edges.append({
            "id": f"edge-company-order-{order.id}",
            "source": f"company-{order.company_id}",
            "target": order_id,
            "label": "placed",
            "confidence": 0.99,
            "source_record_id": order.source_record_id,
            "evidence": f"Order ledger · {order.source_record_id}",
        })
        if product.id not in seen_products:
            nodes.append({
                "id": product_id,
                "type": "product",
                "label": product.name,
                "description": product.category,
                "confidence": 0.99,
                "source": "Synthetic product catalogue",
                "source_record_id": f"SYN-PROD-{product.id:03d}",
                "details": {"category": product.category, "unit_price": product.unit_price},
            })
            seen_products.add(product.id)
        edges.append({
            "id": f"edge-order-product-{order.id}",
            "source": order_id,
            "target": product_id,
            "label": f"bought ×{order.quantity}",
            "confidence": 0.99,
            "source_record_id": order.source_record_id,
            "evidence": f"Order ledger · {order.source_record_id}",
        })
    return {
        "nodes": nodes,
        "edges": edges,
        "identity_record_count": len(identity_companies),
        "synthetic_data": True,
    }


@app.get("/api/territories")
def territories(
    city: str = Query(default="", max_length=80),
    district: str = Query(default="", max_length=80),
    pincode: str = Query(default="", max_length=6, pattern=r"^\d{0,6}$"),
    industry: str = Query(default="", max_length=80),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=100_000),
    db: Session = Depends(get_db),
):
    filters = _company_filters(city=city, district=district, pincode=pincode, industry=industry, prospects=False)
    activity_by_company = (
        select(Interaction.company_id.label("company_id"), func.count(Interaction.id).label("activity"))
        .group_by(Interaction.company_id)
        .subquery()
    )
    grouped = (
        select(
            Company.city.label("city"),
            Company.district.label("district"),
            Company.pincode.label("pincode"),
            Company.industry.label("industry"),
            func.count(Company.id).label("customers"),
            func.coalesce(func.sum(activity_by_company.c.activity), 0).label("activity"),
            func.round(func.sum(Company.annual_revenue * 0.08)).label("potential"),
        )
        .select_from(Company)
        .outerjoin(activity_by_company, activity_by_company.c.company_id == Company.id)
        .where(*filters)
        .group_by(Company.city, Company.district, Company.pincode, Company.industry)
        .subquery()
    )
    total = db.scalar(select(func.count()).select_from(grouped)) or 0
    items = db.execute(
        select(grouped)
        .order_by(grouped.c.activity.desc(), grouped.c.customers.desc(), grouped.c.potential.desc())
        .limit(limit).offset(offset)
    ).mappings().all()
    return {
        "items": [dict(row) for row in items],
        "count": len(items),
        "total": total,
        "limit": limit,
        "offset": offset,
        "potential_formula": "8% of annual revenue fields in the synthetic dataset",
        "synthetic_data": True,
    }


@app.get("/api/leads")
def leads(
    reference_company_id: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=100_000),
    db: Session = Depends(get_db),
):
    if reference_company_id is not None:
        reference_company = db.get(Company, reference_company_id)
        if not reference_company:
            raise HTTPException(status_code=404, detail="Reference company not found")
        if reference_company.is_prospect:
            raise HTTPException(status_code=422, detail="Reference company must be an existing customer")
        customers = [reference_company]
    else:
        customers = db.scalars(
            select(Company).where(Company.is_prospect.is_(False))
            .order_by(Company.annual_revenue.desc()).limit(50)
        ).all()
    total = db.scalar(select(func.count(Company.id)).where(Company.is_prospect.is_(True))) or 0
    prospects = db.scalars(
        select(Company).where(Company.is_prospect.is_(True))
        .order_by(Company.name, Company.id).limit(limit).offset(offset)
    ).all()
    records = [*customers, *prospects]
    source_record_ids: dict[int, str] = {}
    source_records = db.execute(
        select(ImportRecord.company_id, ImportRecord.source_record_id)
        .where(ImportRecord.company_id.in_([company.id for company in records]))
        .order_by(ImportRecord.imported_at.desc(), ImportRecord.id.desc())
    ).all()
    for company_id, source_record_id in source_records:
        source_record_ids.setdefault(company_id, source_record_id)
    feature_rows = [
        {
            f"industry:{company.industry}": 1.0,
            f"city:{company.city}": 1.0,
            f"district:{company.district}": 1.0,
            f"pincode_area:{company.pincode[:3]}": 1.0,
        }
        for company in records
    ]
    similarities = np.empty((0, len(customers)))
    if customers and prospects:
        feature_matrix = DictVectorizer().fit_transform(feature_rows)
        similarities = cosine_similarity(feature_matrix[len(customers):], feature_matrix[:len(customers)])
    results = []
    for index, prospect in enumerate(prospects):
        if customers:
            peer_scores = similarities[index]
            anchor_index = int(np.argmax(peer_scores))
            anchor = customers[anchor_index]
            similarity = float(peer_scores[anchor_index])
            revenue_bonus = min(0.08, anchor.annual_revenue / 225_000_000)
            profile_contribution = similarity * 0.85
            uncapped_score = profile_contribution + revenue_bonus
            score = min(0.94, uncapped_score)
            evidence = [f"{similarity:.0%} profile similarity to {anchor.name}"]
            matching_fields = []
            unmatched_fields = []
            for label, left, right in (
                ("Industry", prospect.industry, anchor.industry),
                ("City", prospect.city, anchor.city),
                ("District", prospect.district, anchor.district),
                ("PIN area", prospect.pincode[:3], anchor.pincode[:3]),
            ):
                if left == right:
                    evidence.append(f"Shared {label.lower()}: {left}")
                    matching_fields.append(label)
                else:
                    unmatched_fields.append({
                        "attribute": label,
                        "prospect_value": left,
                        "reference_value": right,
                    })
            evidence.append(f"Reference account · {anchor.name} · ₹{anchor.annual_revenue / 1_000_000:.1f}M annual revenue")
            components = {"profile_similarity": round(similarity, 4), "reference_revenue_bonus": round(revenue_bonus, 4)}
            score_breakdown = {
                "profile_similarity_contribution": round(profile_contribution, 4),
                "positive_adjustments": round(revenue_bonus, 4),
                "negative_adjustments": 0.0,
                "uncapped_score": round(uncapped_score, 4),
                "final_bounded_score": round(score, 4),
                "score_cap": 0.94,
            }
            limiting_factors = []
            if unmatched_fields:
                comparisons = "; ".join(
                    f"{field['attribute']}: {field['prospect_value'] or 'unknown'} vs {field['reference_value'] or 'unknown'}"
                    for field in unmatched_fields
                )
                limiting_factors.append({
                    "type": "no_additional_contribution",
                    "label": "Profile fields without a shared feature",
                    "detail": f"{comparisons}. These fields did not add another cosine-similarity feature to this comparison.",
                })
            missing_attributes = [
                label
                for label, value in (
                    ("GSTIN", prospect.gstin),
                    ("email", prospect.email),
                    ("phone", prospect.phone),
                    ("address", prospect.address),
                    ("industry", prospect.industry),
                    ("city", prospect.city),
                    ("district", prospect.district),
                    ("PIN code", prospect.pincode),
                )
                if not value or not str(value).strip()
            ]
            if missing_attributes:
                limiting_factors.append({
                    "type": "missing_information",
                    "label": "Unavailable profile attributes",
                    "detail": f"{', '.join(missing_attributes)} unavailable or unverified. Missing values are not treated as mismatches.",
                })
            limiting_factors.append({
                "type": "partial_evidence",
                "label": "Partial profile similarity",
                "detail": f"{len(matching_fields)} of 4 compared profile features are shared with the reference account.",
            })
            limiting_factors.append({
                "type": "no_additional_contribution",
                "label": "Revenue adjustment scope",
                "detail": f"The formula uses only the reference account's annual revenue; the prospect's revenue does not add an adjustment.",
            })
            if uncapped_score > 0.94:
                limiting_factors.append({
                    "type": "bounded_adjustment",
                    "label": "Final score ceiling",
                    "detail": "The uncapped score exceeds 94%, so the displayed final score is bounded at 94%.",
                })
        else:
            anchor = None
            score = 0.0
            evidence = ["No high-value customer profiles are available for comparison"]
            matching_fields = []
            components = {"profile_similarity": 0.0, "reference_revenue_bonus": 0.0}
            score_breakdown = {
                "profile_similarity_contribution": 0.0,
                "positive_adjustments": 0.0,
                "negative_adjustments": 0.0,
                "uncapped_score": 0.0,
                "final_bounded_score": 0.0,
                "score_cap": 0.94,
            }
            limiting_factors = [{
                "type": "missing_information",
                "label": "No comparison reference",
                "detail": "No high-value customer profile is available, so profile and revenue adjustments could not be calculated.",
            }]
        results.append({
            **company_record(prospect),
            "score": round(score, 2),
            "score_type": "heuristic_similarity_rank",
            "score_components": components,
            "score_breakdown": score_breakdown,
            "limiting_factors": limiting_factors,
            "matching_fields": matching_fields,
            "reference_company": anchor.name if anchor else None,
            "reference_company_id": anchor.id if anchor else None,
            "source_record_id": source_record_ids.get(prospect.id),
            "reference_source_record_id": source_record_ids.get(anchor.id) if anchor else None,
            "evidence": evidence,
            "classification": "Inferred",
        })
    results.sort(key=lambda row: (-row["score"], row["name"]))
    return {
        "items": results,
        "count": len(results),
        "total": total,
        "limit": limit,
        "offset": offset,
        "reference_company": (
            company_record(customers[0])
            if reference_company_id is not None and customers
            else None
        ),
        "score_explanation": "Cosine similarity over industry and location features, weighted by a bounded reference-account revenue adjustment; not a trained probability.",
        "synthetic_data": True,
    }


@app.get("/api/predictions/{company_id}")
def predictions(company_id: int = Path(gt=0), db: Session = Depends(get_db)):
    company = db.get(Company, company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    return {
        "company": company.name,
        "items": _recommendations(company, db),
        "notice": "Rule-based peer purchase affinity with synthetic browsing and interaction signals. This is a ranking, not a trained probability or confirmed customer intent.",
        "synthetic_data": True,
    }


@app.get("/api/records")
def imported_records(
    q: str = Query(default="", max_length=160),
    source: str = Query(default="", max_length=100),
    resolution_status: str = Query(default="", max_length=32),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
):
    company_alias = aliased(Company)
    filters = []
    if q.strip():
        filters.append(or_(
            _contains(company_alias.name, q),
            _contains(company_alias.gstin, q),
            _contains(company_alias.email, q),
            _contains(company_alias.phone, q),
            _contains(ImportRecord.source_record_id, q),
        ))
    if source.strip():
        filters.append(_contains(ImportRecord.source, source))
    if resolution_status:
        if resolution_status not in {"loaded", "pending_review", "reviewed"}:
            raise HTTPException(status_code=422, detail="resolution_status must be loaded, pending_review, or reviewed")
        filters.append(ImportRecord.resolution_status == resolution_status)
    total = db.scalar(
        select(func.count(ImportRecord.id)).join(company_alias, ImportRecord.company_id == company_alias.id).where(*filters)
    ) or 0
    rows = db.execute(
        select(ImportRecord, company_alias)
        .join(company_alias, ImportRecord.company_id == company_alias.id)
        .where(*filters)
        .order_by(ImportRecord.imported_at.desc(), ImportRecord.id)
        .limit(limit).offset(offset)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "company_id": company.id,
                "company_name": company.name,
                "source": row.source,
                "source_record_id": row.source_record_id,
                "record_type": row.record_type,
                "resolution_status": row.resolution_status,
                "payload": row.payload,
                "imported_at": row.imported_at.isoformat(),
            }
            for row, company in rows
        ],
        "count": len(rows),
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.get("/api/resolutions")
def resolutions(
    status: Literal["pending", "approved", "rejected", "all"] = "pending",
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
):
    left_company, right_company = aliased(Company), aliased(Company)
    filters = [] if status == "all" else [MatchReview.status == status]
    total = db.scalar(select(func.count(MatchReview.id)).where(*filters)) or 0
    rows = db.execute(
        select(MatchReview, left_company, right_company)
        .join(left_company, MatchReview.left_company_id == left_company.id)
        .join(right_company, MatchReview.right_company_id == right_company.id)
        .where(*filters)
        .order_by(MatchReview.confidence.desc(), MatchReview.id)
        .limit(limit).offset(offset)
    ).all()
    review_ids = [review.id for review, _, _ in rows]
    audit_rows = db.scalars(
        select(ReviewDecisionAudit).where(ReviewDecisionAudit.review_id.in_(review_ids))
        .order_by(ReviewDecisionAudit.created_at.desc())
    ).all() if review_ids else []
    audits_by_review: dict[int, list[ReviewDecisionAudit]] = {}
    for audit in audit_rows:
        audits_by_review.setdefault(audit.review_id, []).append(audit)
    company_ids = {
        company_id
        for review, left, right in rows
        for company_id in (left.id, right.id)
    }
    source_record_ids: dict[int, str] = {}
    if company_ids:
        source_rows = db.execute(
            select(ImportRecord.company_id, ImportRecord.source_record_id)
            .where(ImportRecord.company_id.in_(company_ids))
            .order_by(ImportRecord.imported_at.desc(), ImportRecord.id.desc())
        ).all()
        for company_id, source_record_id in source_rows:
            source_record_ids.setdefault(company_id, source_record_id)
    return {
        "items": [
            {
                "id": review.id,
                "confidence": review.confidence,
                "score_type": "rule_based_heuristic",
                "signals": review.signals,
                "contradictions": review.contradictions,
                "status": review.status,
                "created_at": review.created_at.isoformat(),
                "reviewed_at": review.reviewed_at.isoformat() if review.reviewed_at else None,
                "decisions": [
                    {"decision": audit.decision, "reviewer": audit.reviewer, "reason": audit.reason,
                     "previous_identity_group": audit.previous_identity_group,
                     "resulting_identity_group": audit.resulting_identity_group,
                     "created_at": audit.created_at.isoformat()}
                    for audit in audits_by_review.get(review.id, [])
                ],
                "left": {**company_record(left), "source_record_id": source_record_ids.get(left.id)},
                "right": {**company_record(right), "source_record_id": source_record_ids.get(right.id)},
            }
            for review, left, right in rows
        ],
        "count": len(rows),
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.get("/api/review-audit")
def review_audit(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    db: Session = Depends(get_db),
):
    total = db.scalar(select(func.count(ReviewDecisionAudit.id))) or 0
    rows = db.execute(
        select(ReviewDecisionAudit, MatchReview)
        .join(MatchReview, ReviewDecisionAudit.review_id == MatchReview.id)
        .order_by(ReviewDecisionAudit.created_at.desc(), ReviewDecisionAudit.id.desc())
        .limit(limit).offset(offset)
    ).all()
    companies_by_id = {
        company.id: company
        for company in db.scalars(
            select(Company).where(Company.id.in_({
                company_id for _, review in rows
                for company_id in (review.left_company_id, review.right_company_id)
            }))
        ).all()
    } if rows else {}
    return {
        "items": [
            {
                "id": audit.id,
                "review_id": audit.review_id,
                "decision": audit.decision,
                "previous_status": audit.previous_status,
                "reviewer": audit.reviewer,
                "reason": audit.reason,
                "previous_identity_group": audit.previous_identity_group,
                "resulting_identity_group": audit.resulting_identity_group,
                "created_at": audit.created_at.isoformat(),
                "companies": [
                    company_record(companies_by_id[company_id])
                    for company_id in (review.left_company_id, review.right_company_id)
                    if company_id in companies_by_id
                ],
            }
            for audit, review in rows
        ],
        "count": len(rows),
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.post("/api/resolutions/scan")
def scan_resolutions(
    minimum_confidence: float = Query(default=0.35, ge=0.0, le=1.0),
    db: Session = Depends(get_db),
):
    companies = db.scalars(select(Company).order_by(Company.id)).all()
    people = db.scalars(select(Person).order_by(Person.id)).all()
    related: dict[int, dict[str, list[str]]] = {}
    for person in people:
        record = related.setdefault(person.company_id, {"related_emails": [], "related_phones": []})
        if person.email:
            record["related_emails"].append(person.email)
        if person.phone:
            record["related_phones"].append(person.phone)
    records = []
    for company in companies:
        records.append({
            "id": company.id,
            "name": company.name,
            "gstin": company.gstin,
            "email": company.email,
            "phone": company.phone,
            "address": company.address,
            "pincode": company.pincode,
            "industry": company.industry,
            **related.get(company.id, {"related_emails": [], "related_phones": []}),
        })
    candidates = find_candidate_matches(records, minimum_confidence=minimum_confidence)
    existing = {
        tuple(sorted((left_id, right_id)))
        for left_id, right_id in db.execute(
            select(MatchReview.left_company_id, MatchReview.right_company_id)
        ).all()
    }
    new_reviews = []
    for candidate in candidates:
        pair = tuple(sorted((candidate["left"]["id"], candidate["right"]["id"])))
        if pair in existing:
            continue
        new_reviews.append(MatchReview(
            left_company_id=candidate["left"]["id"],
            right_company_id=candidate["right"]["id"],
            confidence=candidate["confidence"],
            signals=candidate["signals"],
            contradictions=candidate["contradictions"],
            status="pending",
        ))
        existing.add(pair)
    db.add_all(new_reviews)
    db.commit()
    return {
        "created": len(new_reviews),
        "candidates_evaluated": len(candidates),
        "already_tracked": len(candidates) - len(new_reviews),
        "pending": db.scalar(select(func.count(MatchReview.id)).where(MatchReview.status == "pending")) or 0,
        "auto_merged": 0,
        "notice": "Candidate generation never merges records automatically; every new pair requires human review.",
    }


@app.patch("/api/resolutions/{review_id}")
def review_resolution(review_id: int = Path(gt=0), decision: ReviewDecision = ..., db: Session = Depends(get_db)):
    review = db.get(MatchReview, review_id)
    if not review:
        raise HTTPException(status_code=404, detail="Resolution candidate not found")
    if review.status != "pending":
        if review.status == decision.status:
            return {"id": review.id, "status": review.status, "unchanged": True}
        raise HTTPException(status_code=409, detail="A reviewed decision is immutable; its audit history must be preserved.")
    if decision.status == "approved" and review.contradictions and not decision.acknowledge_conflicts:
        raise HTTPException(
            status_code=409,
            detail="This candidate has contradictory evidence. Explicitly acknowledge the conflicts before approval.",
        )

    left_company = db.get(Company, review.left_company_id)
    right_company = db.get(Company, review.right_company_id)
    if not left_company or not right_company:
        raise HTTPException(status_code=409, detail="A source company record no longer exists")
    previous_group = right_company.identity_group
    resulting_group = left_company.identity_group if decision.status == "approved" else previous_group
    now = datetime.utcnow()
    review.status = decision.status
    review.reviewed_at = now
    if decision.status == "approved" and previous_group != resulting_group:
        db.execute(
            update(Company).where(Company.identity_group == previous_group)
            .values(identity_group=resulting_group, updated_at=now)
        )
    import_status = "reviewed"
    db.execute(
        update(ImportRecord)
        .where(ImportRecord.company_id.in_([left_company.id, right_company.id]))
        .values(resolution_status=import_status)
    )
    db.add(ReviewDecisionAudit(
        review_id=review.id,
        previous_status="pending",
        decision=decision.status,
        previous_identity_group=previous_group,
        resulting_identity_group=resulting_group,
        reviewer="local-demo",
        reason=decision.reason,
        created_at=now,
    ))
    db.commit()
    return {"id": review.id, "status": review.status, "identity_group": resulting_group}
