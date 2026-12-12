"""SHAP attributions for Stage 1 (XGBoost TreeSHAP) and Stage 2 (LogisticRegression LinearSHAP)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from config import FEATURE_COLUMNS, FEATURE_META
from predict import preprocess_row


def _format_value(col_name: str, val: Any) -> str | float | int:
    if col_name == "Type":
        return str(val)
    num = float(val)
    if col_name in ("Rotational speed rpm", "Tool wear min"):
        return int(round(num))
    return round(num, 1)


def _rank_top_three(raw_df: pd.DataFrame, contribs: np.ndarray) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for idx, col_name in enumerate(FEATURE_COLUMNS):
        meta = FEATURE_META[col_name]
        c = float(contribs[idx])
        items.append(
            {
                "feature": meta["label"],
                "value": _format_value(col_name, raw_df.iloc[0][col_name]),
                "unit": meta["unit"],
                "impact": c,
                "direction": "increases" if c > 0 else "decreases",
            }
        )
    items.sort(key=lambda x: abs(x["impact"]), reverse=True)
    return items[:3]


def _stage1_tree_shap(stage1_model: Any, scaled_df: pd.DataFrame) -> np.ndarray:
    """Compute exact TreeSHAP values natively via XGBoost Booster.predict(pred_contribs=True)."""
    import xgboost as xgb

    booster = stage1_model.get_booster()
    dmatrix = xgb.DMatrix(scaled_df, feature_names=list(scaled_df.columns))
    # Shape is (1, n_features + 1); last column is bias/expected value
    contribs = booster.predict(dmatrix, pred_contribs=True)
    return np.asarray(contribs[0, : len(FEATURE_COLUMNS)], dtype=float)


def _stage2_linear_shap(
    stage2_model: Any,
    scaled_df: pd.DataFrame,
    baseline: np.ndarray,
    class_index: int,
) -> np.ndarray:
    """Exact LinearSHAP for LogisticRegression: coef_[class_index] * (x_scaled - baseline)."""
    coefs = np.asarray(stage2_model.coef_[class_index], dtype=float)
    x_vals = np.asarray(scaled_df.iloc[0].values, dtype=float)
    return coefs * (x_vals - np.asarray(baseline, dtype=float))


def _resolve_stage2_class_index(models: dict[str, Any], prediction: dict[str, Any]) -> int:
    stage2_model = models["stage2_model"]
    classes = np.asarray(stage2_model.classes_)
    failure_type = prediction.get("failure_type")
    if failure_type:
        encoded = models["stage2_label_encoder"].transform([failure_type])[0]
        matches = np.where(classes == encoded)[0]
        if len(matches) > 0:
            return int(matches[0])
    if prediction.get("stage2_class_index") is not None:
        return int(prediction["stage2_class_index"])
    raise RuntimeError("Unable to resolve Stage 2 class index for SHAP explanation.")


def explain_row(
    row: dict[str, Any] | pd.DataFrame,
    prediction: dict[str, Any],
    models: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Return top 3 SHAP feature attributions for Stage 1 and (if flagged) Stage 2."""
    if not models or not models.get("loaded"):
        raise RuntimeError("Models must be loaded to compute SHAP explanations.")

    raw_df, scaled_df = preprocess_row(row, models)

    stage1_contribs = _stage1_tree_shap(models["stage1_model"], scaled_df)
    stage1_output = {
        "target": "Failure",
        "top_features": _rank_top_three(raw_df, stage1_contribs),
    }

    stage2_output: dict[str, Any] | None = None
    if prediction.get("failure_predicted") and prediction.get("failure_type"):
        class_index = _resolve_stage2_class_index(models, prediction)
        stage2_contribs = _stage2_linear_shap(
            models["stage2_model"],
            scaled_df,
            models["stage2_baseline"],
            class_index,
        )
        stage2_output = {
            "target": str(prediction["failure_type"]),
            "top_features": _rank_top_three(raw_df, stage2_contribs),
        }

    return {
        "stage1": stage1_output,
        "stage2": stage2_output,
        "is_stub": False,
    }
