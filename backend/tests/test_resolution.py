from app.resolution import compare_records, find_candidate_matches, normalize_text
from app.evaluate_resolution import evaluate_seed_pairs


def record(**overrides):
    fields = {
        "name": "Aarav Manufacturing Pvt Ltd",
        "gstin": "27ABCDE0010F1Z5",
        "email": "accounts@aarav.example.in",
        "phone": "+91 9876543210",
        "address": "100 MIDC Road Mumbai",
        "pincode": "400001",
        "industry": "Manufacturing",
    }
    return {**fields, **overrides}


def test_normalization_ignores_common_legal_suffixes_and_punctuation():
    variants = [
        "Aarav Manufacturing Pvt Ltd",
        "Aarav Manufacturing Private Limited",
        "Aarav Manufacturing Pvt. Ltd.",
        "Aarav Manufacturing, Private Limited",
    ]
    assert len({normalize_text(name) for name in variants}) == 1
    assert normalize_text(variants[0]) == normalize_text("Aarav Manufacturing")


def test_exact_gstin_and_independent_signals_produce_high_confidence_match():
    result = compare_records(record(), record(name="Aarav Manufacturing Private Limited"))
    assert result["decision"] == "high_confidence"
    assert result["confidence"] >= 0.82
    assert len(result["signals"]) >= 3
    assert result["score_type"] == "rule_based_heuristic"
    assert not result["contradictions"]


def test_conflicting_gstin_prevents_automatic_merge_even_with_same_address():
    result = compare_records(record(), record(gstin="29WXYZA9999E1Z5"))
    assert result["decision"] == "manual_review"
    assert result["confidence"] <= 0.3
    assert "GSTIN values differ" in result["contradictions"]


def test_shared_generic_email_and_address_are_weak_evidence():
    result = compare_records(
        record(name="Aarav Manufacturing Pvt Ltd", gstin=None, phone=None, email="team@gmail.com"),
        record(name="Different Business Limited", gstin=None, phone=None, email="team@gmail.com"),
    )
    without_generic_email = compare_records(
        record(name="Aarav Manufacturing Pvt Ltd", gstin=None, phone=None, email=None),
        record(name="Different Business Limited", gstin=None, phone=None, email=None),
    )
    assert result["confidence"] == without_generic_email["confidence"]
    assert not any(signal["name"] == "Email" for signal in result["signals"])
    assert result["decision"] == "distinct"


def test_conflicting_gstins_alone_do_not_generate_candidate():
    candidates = find_candidate_matches([
        record(name="Aarav Manufacturing", email="a@gmail.com", phone=None, address="100 Main Road"),
        record(name="Different Retail Business", gstin="29WXYZA9999E1Z5", email="b@yahoo.com",
               phone=None, address="100 Main Road"),
    ])
    assert candidates == []


def test_generic_email_and_shared_address_do_not_create_identity_candidate():
    candidates = find_candidate_matches([
        record(name="Aarav Manufacturing", gstin=None, email="team@gmail.com", phone=None),
        record(name="Different Retail Business", gstin=None, email="team@gmail.com", phone=None),
    ])
    assert candidates == []


def test_invalid_short_phones_do_not_match():
    result = compare_records(record(phone="123"), record(phone="123"))
    assert not any(signal["name"] == "Phone" for signal in result["signals"])


def test_linked_person_contact_adds_explainable_identity_evidence():
    left = record(related_emails=["contact@aarav.example.in"])
    right = record(
        name="Aarav Manufacturing Pvt Ltd",
        gstin=None,
        email="accounts@other.example.in",
        related_emails=["contact@aarav.example.in"],
    )
    result = compare_records(left, right)
    assert any(signal["name"] == "Related person" and signal["matched"] for signal in result["signals"])
    assert any("Related person" in candidate["name"] for candidate in find_candidate_matches([left, right])[0]["signals"])


def test_candidate_generation_uses_identity_blocks_and_returns_conflicts():
    candidates = find_candidate_matches([record(), record(gstin="29WXYZA9999E1Z5")])
    assert len(candidates) == 1
    assert candidates[0]["contradictions"]
    assert candidates[0]["decision"] == "manual_review"


def test_unrelated_records_at_the_same_address_are_not_candidates():
    left = record(name="Aarav Manufacturing", gstin=None, phone=None, email=None)
    right = record(name="Different Retail Business", gstin=None, phone=None, email=None, industry="Retail")
    assert find_candidate_matches([left, right]) == []


def test_seed_pair_evaluation_reports_computed_metrics_and_review_false_matches():
    report = evaluate_seed_pairs()
    assert report["pair_count"] == 20
    assert report["positive_pairs"] == 16
    assert report["negative_pairs"] == 4
    assert report["candidate_recall"] == 1.0
    assert report["false_merge_rate"] == 0.0
    assert report["false_split_rate"] == 0.0
