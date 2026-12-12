"""Reference tests comparing explain_row() against tests/data/shap_reference.json."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
REF_PATH = ROOT_DIR / "tests" / "data" / "shap_reference.json"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from explain import explain_row  # noqa: E402
from predict import load_models  # noqa: E402


@pytest.fixture(scope="module")
def loaded_models():
    return load_models()


def _prediction_from_ref(entry: dict) -> dict:
    pred = entry["prediction"]
    failure_type = pred["failure_type"]
    flagged = failure_type != "No Failure"
    return {
        "failure_predicted": flagged,
        "failure_type": failure_type if flagged else None,
        "status": pred["status"],
    }


def test_shap_matches_reference(loaded_models) -> None:
    rows = json.loads(REF_PATH.read_text(encoding="utf-8"))
    assert len(rows) == 14, f"Expected 14 rows in {REF_PATH}, found {len(rows)}"

    mismatches: list[str] = []
    for idx, entry in enumerate(rows):
        pred = _prediction_from_ref(entry)
        actual = explain_row(entry["raw"], pred, models=loaded_models)
        expected = entry["shap"]

        assert actual["stage1"]["target"] == expected["stage1"]["target"]
        if expected["stage2"] is None:
            assert actual["stage2"] is None, f"row {idx}: expected stage2=None"
        else:
            assert actual["stage2"] is not None, f"row {idx}: expected stage2 non-None"
            assert actual["stage2"]["target"] == expected["stage2"]["target"]

        for stage_name in ("stage1", "stage2"):
            exp_stage = expected[stage_name]
            if exp_stage is None:
                continue
            act_items = actual[stage_name]["top_features"]
            exp_items = exp_stage["top_features"]
            assert len(act_items) == len(exp_items) == 3

            for pos, (act_item, exp_item) in enumerate(zip(act_items, exp_items)):
                diff = abs(act_item["impact"] - exp_item["impact"])
                if (
                    act_item["feature"] != exp_item["feature"]
                    or act_item["direction"] != exp_item["direction"]
                    or diff > 1e-3
                ):
                    mismatches.append(
                        f"row {idx} {stage_name}[{pos}]: "
                        f"got=({act_item['feature']}, {act_item['direction']}, {act_item['impact']:.6f}) vs "
                        f"ref=({exp_item['feature']}, {exp_item['direction']}, {exp_item['impact']:.6f}) "
                        f"diff={diff:.6f}"
                    )

    if mismatches:
        print(f"\nSHAP reference mismatches ({len(mismatches)}):")
        for line in mismatches[:15]:
            print(f"  - {line}")
    assert not mismatches, f"{len(mismatches)} SHAP mismatch(es) found:\n" + "\n".join(mismatches[:15])
