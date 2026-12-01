import re
from collections import defaultdict
from collections.abc import Mapping

from rapidfuzz.fuzz import ratio


GENERIC_EMAIL_DOMAINS = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "synapse-demo.in"}
GSTIN_PATTERN = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$")


def normalize_text(value: str | None) -> str:
    if not value:
        return ""
    text = value.lower().replace("&", " and ")
    text = re.sub(r"\b(private limited|pvt ltd|pvt limited|limited|ltd|private|pvt)\b", " ", text)
    return re.sub(r"[^a-z0-9]", "", text)


def _gstin(value: str | None) -> str:
    candidate = re.sub(r"[^A-Z0-9]", "", (value or "").upper())
    return candidate if GSTIN_PATTERN.fullmatch(candidate) else ""


def _email(value: str | None) -> tuple[str, str]:
    candidate = (value or "").strip().lower()
    local, separator, domain = candidate.partition("@")
    if not separator or not local or "." not in domain or any(char.isspace() for char in candidate):
        return "", ""
    return candidate, domain


def _phone(value: str | None) -> str:
    digits = re.sub(r"\D", "", value or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits if len(digits) == 10 else ""


def _contact_values(record: Mapping, key: str) -> set[str]:
    values = record.get(key) or []
    if isinstance(values, str):
        values = [values]
    return {value for value in (_email(item)[0] if "email" in key else _phone(item) for item in values) if value}


def compare_records(left: Mapping, right: Mapping) -> dict:
    signals: list[dict] = []
    contradictions: list[str] = []
    score = 0.0

    def signal(
        name: str,
        matched: bool,
        weight: float,
        detail: str,
        similarity: float = 1.0,
        score_similarity: bool = False,
    ) -> None:
        nonlocal score
        contribution = weight * similarity if matched or score_similarity else 0.0
        score += contribution
        signals.append({
            "name": name,
            "matched": matched,
            "weight": round(weight, 4),
            "similarity": round(similarity, 4),
            "contribution": round(contribution, 4),
            "detail": detail,
        })

    left_gst, right_gst = _gstin(left.get("gstin")), _gstin(right.get("gstin"))
    if left_gst and right_gst:
        if left_gst == right_gst:
            signal("GSTIN", True, 0.68, "Exact valid GSTIN match")
        else:
            contradictions.append("GSTIN values differ")
            signal("GSTIN", False, 0.68, "Conflicting valid GSTIN values")

    left_name, right_name = normalize_text(left.get("name")), normalize_text(right.get("name"))
    name_similarity = ratio(left_name, right_name) / 100 if left_name and right_name else 0.0
    if name_similarity:
        signal(
            "Company name",
            name_similarity >= 0.65,
            0.32,
            f"{name_similarity:.0%} normalized name similarity",
            name_similarity,
            score_similarity=True,
        )

    left_email, left_domain = _email(left.get("email"))
    right_email, right_domain = _email(right.get("email"))
    email_is_business = left_domain not in GENERIC_EMAIL_DOMAINS and right_domain not in GENERIC_EMAIL_DOMAINS
    if left_email and right_email and email_is_business:
        if left_email == right_email:
            signal("Email", True, 0.18, "Exact non-generic business email match")
        elif left_domain == right_domain:
            signal("Email domain", True, 0.12, "Shared non-generic business domain")

    left_phone, right_phone = _phone(left.get("phone")), _phone(right.get("phone"))
    if left_phone and right_phone:
        if left_phone == right_phone:
            signal("Phone", True, 0.18, "Exact normalized phone match")
        else:
            contradictions.append("Phone numbers differ")

    left_pin, right_pin = str(left.get("pincode") or "").strip(), str(right.get("pincode") or "").strip()
    if left_pin and right_pin and left_pin == right_pin:
        signal("PIN code", True, 0.04, f"Shared PIN code {left_pin}")

    left_address, right_address = normalize_text(left.get("address")), normalize_text(right.get("address"))
    address_similarity = ratio(left_address, right_address) / 100 if left_address and right_address else 0.0
    if address_similarity >= 0.8:
        signal("Address", True, 0.08, f"{address_similarity:.0%} address similarity", address_similarity)

    left_industry, right_industry = (left.get("industry") or "").strip().casefold(), (right.get("industry") or "").strip().casefold()
    if left_industry and right_industry:
        signal("Industry", left_industry == right_industry, 0.02, "Same industry" if left_industry == right_industry else "Industry differs")

    shared_contact = (
        _contact_values(left, "related_emails") & _contact_values(right, "related_emails")
    ) or (
        _contact_values(left, "related_phones") & _contact_values(right, "related_phones")
    )
    if shared_contact:
        signal("Related person", True, 0.08, "A linked contact shares a non-generic email or valid phone")

    matched = [item for item in signals if item["matched"]]
    confidence = min(score, 0.99)
    has_gstin_conflict = "GSTIN values differ" in contradictions
    if has_gstin_conflict:
        confidence = min(confidence, 0.3)
    strong_signal_names = {"GSTIN", "Company name", "Email", "Email domain", "Phone", "Related person"}
    strong_matches = sum(item["name"] in strong_signal_names for item in matched)
    independent_identity_match = any(
        item["name"] in {"Company name", "Email", "Email domain", "Phone", "Related person"}
        for item in matched
    )

    if (
        not contradictions
        and confidence >= 0.82
        and strong_matches >= 3
    ):
        decision = "high_confidence"
    elif (
        confidence >= 0.35 and len(matched) >= 2
    ) or (
        has_gstin_conflict and independent_identity_match
    ):
        decision = "manual_review"
    else:
        decision = "distinct"

    return {
        "confidence": round(confidence, 4),
        "score_type": "rule_based_heuristic",
        "signals": signals,
        "contradictions": contradictions,
        "decision": decision,
    }


def _blocking_keys(record: Mapping) -> set[str]:
    keys: set[str] = set()
    gstin = _gstin(record.get("gstin"))
    if gstin:
        keys.add(f"gstin:{gstin}")
    normalized_name = normalize_text(record.get("name"))
    if normalized_name:
        keys.add(f"name:{normalized_name[:6]}")
    email, domain = _email(record.get("email"))
    if email and domain not in GENERIC_EMAIL_DOMAINS:
        keys.add(f"domain:{domain}")
    phone = _phone(record.get("phone"))
    if phone:
        keys.add(f"phone:{phone}")
    for related_email in _contact_values(record, "related_emails"):
        if _email(related_email)[1] not in GENERIC_EMAIL_DOMAINS:
            keys.add(f"contact-email:{related_email}")
    for related_phone in _contact_values(record, "related_phones"):
        keys.add(f"contact-phone:{related_phone}")
    return keys


def find_candidate_matches(records: list[Mapping], minimum_confidence: float = 0.35) -> list[dict]:
    blocked: dict[str, list[int]] = defaultdict(list)
    for index, record in enumerate(records):
        for key in _blocking_keys(record):
            blocked[key].append(index)

    candidate_indexes: set[tuple[int, int]] = set()
    for indexes in blocked.values():
        for position, left_index in enumerate(indexes):
            for right_index in indexes[position + 1:]:
                candidate_indexes.add((left_index, right_index))

    matches = []
    for left_index, right_index in sorted(candidate_indexes):
        left, right = records[left_index], records[right_index]
        result = compare_records(left, right)
        matched_names = {signal["name"] for signal in result["signals"] if signal["matched"]}
        has_direct_identity_evidence = bool(
            matched_names & {"Email", "Email domain", "Phone", "Related person"}
        )
        has_exact_gstin = "GSTIN" in matched_names
        if (
            has_exact_gstin
            or (
                result["confidence"] >= minimum_confidence
                and has_direct_identity_evidence
            )
            or (
                "GSTIN values differ" in result["contradictions"]
                and has_direct_identity_evidence
            )
        ):
            matches.append({"left": left, "right": right, **result})
    return matches
