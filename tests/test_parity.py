"""Parity test suite comparing FastAPI POST /api/predict handler against notebook outputs."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
CSV_PATH = ROOT_DIR / "tests" / "data" / "parity_test_rows.csv"

# predict_row() rounds failure_probability and confidence to 4 decimals (max error 5e-5).
PARITY_TOLERANCE = 5e-5

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app as app_mod  # noqa: E402


async def _init_lifespan() -> tuple[Any, Any]:
    ctx = app_mod.lifespan(app_mod.app)
    await ctx.__aenter__()
    return ctx, app_mod.app.state


@pytest.fixture(scope="module")
def loaded_backend():
    ctx, state = asyncio.run(_init_lifespan())
    try:
        assert state.model_error is None, f"Model load error: {state.model_error}"
        assert state.models and state.models.get("loaded"), "Models failed to load"
        yield state
    finally:
        asyncio.run(ctx.__aexit__(None, None, None))


def test_parity_with_notebook(loaded_backend) -> None:
    df = pd.read_csv(CSV_PATH)
    total = len(df)
    assert total == 1995, f"Expected 1995 rows in {CSV_PATH}, found {total}"

    mismatches: list[str] = []
    max_prob_diff = 0.0
    max_conf_diff = 0.0

    for idx, row in df.iterrows():
        req = app_mod.PredictRequest(
            type=str(row["Type"]).strip().upper(),
            air_temp_k=float(row["Air temperature K"]),
            process_temp_k=float(row["Process temperature K"]),
            rotational_speed_rpm=float(row["Rotational speed rpm"]),
            torque_nm=float(row["Torque Nm"]),
            tool_wear_min=float(row["Tool wear min"]),
            use_ai=False,
        )
        pred = app_mod.predict(req)["prediction"]

        expected_prob = float(row["failure_probability"])
        expected_flagged = bool(row["flagged"])
        expected_type = str(row["predicted_type"])

        prob_diff = abs(float(pred["failure_probability"]) - expected_prob)
        max_prob_diff = max(max_prob_diff, prob_diff)
        if prob_diff > PARITY_TOLERANCE:
            mismatches.append(
                f"row {idx}: prob backend={pred['failure_probability']} vs notebook={expected_prob} (diff={prob_diff:.6g})"
            )

        actual_flagged = bool(pred["failure_predicted"])
        if actual_flagged != expected_flagged:
            mismatches.append(
                f"row {idx}: flagged backend={actual_flagged} vs notebook={expected_flagged} "
                f"(prob={pred['failure_probability']}, threshold={loaded_backend.models['threshold']})"
            )

        actual_type = pred["failure_type"] if pred["failure_type"] is not None else "No Failure"
        if expected_flagged:
            if actual_type != expected_type:
                mismatches.append(f"row {idx}: type backend={actual_type!r} vs notebook={expected_type!r}")
            expected_conf = float(row["type_confidence"])
            if pred["confidence"] is None:
                mismatches.append(f"row {idx}: confidence backend=None vs notebook={expected_conf}")
            else:
                conf_diff = abs(float(pred["confidence"]) - expected_conf)
                max_conf_diff = max(max_conf_diff, conf_diff)
                if conf_diff > PARITY_TOLERANCE:
                    mismatches.append(
                        f"row {idx}: confidence backend={pred['confidence']} vs notebook={expected_conf} (diff={conf_diff:.6g})"
                    )
        else:
            if actual_type != "No Failure":
                mismatches.append(f"row {idx}: unflagged type backend={actual_type!r} vs 'No Failure'")

    print(
        f"\nParity summary: total={total}, mismatches={len(mismatches)}, "
        f"max_prob_diff={max_prob_diff:.6g}, max_conf_diff={max_conf_diff:.6g}"
    )
    if mismatches:
        print("First mismatches (up to 10):")
        for msg in mismatches[:10]:
            print(f"  - {msg}")

    assert not mismatches, f"{len(mismatches)} parity mismatch(es) found; first 10:\n" + "\n".join(mismatches[:10])
