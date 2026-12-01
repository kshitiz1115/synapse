import json

from sklearn.metrics import f1_score, precision_score, recall_score

from app.resolution import compare_records, find_candidate_matches
from app.seed import build_company


def _resolution_fields(company: dict) -> dict:
    return {
        key: company[key]
        for key in ("name", "gstin", "email", "phone", "address", "pincode", "industry")
    }


def evaluate_seed_pairs() -> dict:
    labels = []
    predictions = []
    candidate_hits = []
    for index in range(20):
        left = _resolution_fields(build_company(index))
        right_company = build_company(index, variation=index + 1)
        if index >= 16:
            right_company["gstin"] = f"{['27', '29', '36', '33'][index - 16]}WXYZA{index + 900:04d}E1Z5"
            right_company["phone"] = f"+91 97{index:02d}123456"
        right = _resolution_fields(right_company)
        is_duplicate = index < 16
        result = compare_records(left, right)
        candidates = find_candidate_matches([left, right])
        labels.append(is_duplicate)
        predictions.append(result["decision"] == "high_confidence")
        candidate_hits.append(bool(candidates))

    positive_count = sum(labels)
    negative_count = len(labels) - positive_count
    false_merges = sum(not label and prediction for label, prediction in zip(labels, predictions))
    false_splits = sum(label and not prediction for label, prediction in zip(labels, predictions))
    return {
        "dataset": "Deterministic synthetic duplicate and contradictory pairs from app.seed.build_company",
        "pair_count": len(labels),
        "positive_pairs": positive_count,
        "negative_pairs": negative_count,
        "candidate_recall": round(sum(hit for hit, label in zip(candidate_hits, labels) if label) / max(positive_count, 1), 4),
        "precision": round(precision_score(labels, predictions, zero_division=0), 4),
        "recall": round(recall_score(labels, predictions, zero_division=0), 4),
        "f1": round(f1_score(labels, predictions, zero_division=0), 4),
        "false_merge_rate": round(false_merges / max(negative_count, 1), 4),
        "false_split_rate": round(false_splits / max(positive_count, 1), 4),
        "limitations": [
            "This is a small, deliberately constructed synthetic pair set, not a representative production benchmark.",
            "High-confidence decisions are treated as predicted merges; manual-review candidates are not counted as merges.",
        ],
    }


if __name__ == "__main__":
    print(json.dumps(evaluate_seed_pairs(), indent=2))
