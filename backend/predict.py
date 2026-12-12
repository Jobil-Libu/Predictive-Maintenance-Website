"""Real Stage 1 & Stage 2 prediction pipeline loading artifacts from `models/`."""

from __future__ import annotations

import os
import pickle
from pathlib import Path
from typing import Any

import pandas as pd

from config import (
    BORDERLINE_MARGIN,
    FAILURE_THRESHOLD,
    FEATURE_COLUMNS,
    LOW_CONFIDENCE_CUTOFF,
)


class ModelLoadError(RuntimeError):
    """Raised when required ML model artifacts or ML libraries cannot be loaded."""


def _load_artifact(path: Path) -> Any:
    if not path.exists():
        raise ModelLoadError(f"Missing model artifact: {path}")
    try:
        import joblib

        return joblib.load(path)
    except ImportError:
        with path.open("rb") as f:
            return pickle.load(f)


def _resolve_model_dir() -> Path:
    env_dir = os.getenv("MODEL_DIR", "").strip()
    if env_dir:
        candidate = Path(env_dir)
        if not candidate.is_absolute():
            candidate = Path(__file__).resolve().parent.parent / candidate
        return candidate
    return Path(__file__).resolve().parent.parent / "models"


def load_models() -> dict[str, Any]:
    """Load preprocessors, Stage 1 XGBoost, threshold, and Stage 2 LogisticRegression once."""
    model_dir = _resolve_model_dir()
    required_files = {
        "ordinal_encoder": model_dir / "ordinal_encoder.pkl",
        "scaler": model_dir / "scaler.pkl",
        "stage1_threshold": model_dir / "stage1_threshold.pkl",
        "stage2_model": model_dir / "stage2_final_model.pkl",
        "stage2_label_encoder": model_dir / "stage2_label_encoder.pkl",
        "background_stage2": model_dir / "background_stage2.pkl",
    }
    stage1_path = model_dir / "stage1_final_model.json"

    try:
        from xgboost import XGBClassifier

        loaded = {name: _load_artifact(path) for name, path in required_files.items()}
        if not stage1_path.exists():
            raise ModelLoadError(f"Missing model artifact: {stage1_path}")
        stage1_model = XGBClassifier()
        stage1_model.load_model(str(stage1_path))
    except ModuleNotFoundError as exc:
        raise ModelLoadError(
            f"Missing Python ML dependency '{exc.name}' required by model artifacts. "
            "Run: pip install -r backend/requirements.txt"
        ) from exc
    except ModelLoadError:
        raise
    except Exception as exc:
        raise ModelLoadError(f"Failed to load models from {model_dir}: {exc}") from exc

    if loaded.get("stage1_threshold") is None:
        raise ModelLoadError("Missing threshold value in stage1_threshold.pkl.")
    threshold = float(loaded["stage1_threshold"])
    if abs(threshold - FAILURE_THRESHOLD) > 1e-6:
        raise ModelLoadError(
            f"Threshold mismatch: models/stage1_threshold.pkl ({threshold}) differs from "
            f"data/model_info.json settings.threshold ({FAILURE_THRESHOLD}) by more than 1e-6."
        )

    bg2_df = loaded["background_stage2"]
    stage2_baseline = bg2_df[FEATURE_COLUMNS].mean(axis=0).to_numpy(dtype=float)

    return {
        "loaded": True,
        "is_stub": False,
        "model_dir": str(model_dir),
        "ordinal_encoder": loaded["ordinal_encoder"],
        "scaler": loaded["scaler"],
        "stage1_model": stage1_model,
        "threshold": threshold,
        "stage2_model": loaded["stage2_model"],
        "stage2_label_encoder": loaded["stage2_label_encoder"],
        "stage2_baseline": stage2_baseline,
    }


def _to_record(row: dict[str, Any] | pd.DataFrame) -> dict[str, Any]:
    if isinstance(row, pd.DataFrame):
        if row.empty:
            raise ValueError("Input DataFrame must contain at least one row.")
        return row.iloc[0].to_dict()
    return dict(row)


def preprocess_row(row: dict[str, Any] | pd.DataFrame, models: dict[str, Any]) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Build raw model-column DataFrame and scaled DataFrame matching training pipeline."""
    data = _to_record(row)

    raw_df = pd.DataFrame(
        [
            {
                "Type": str(data.get("Type", data.get("type", "M"))).strip().upper(),
                "Air temperature K": float(data.get("Air temperature K", data.get("air_temp_k"))),
                "Process temperature K": float(data.get("Process temperature K", data.get("process_temp_k"))),
                "Rotational speed rpm": float(data.get("Rotational speed rpm", data.get("rotational_speed_rpm"))),
                "Torque Nm": float(data.get("Torque Nm", data.get("torque_nm"))),
                "Tool wear min": float(data.get("Tool wear min", data.get("tool_wear_min"))),
            }
        ],
        columns=FEATURE_COLUMNS,
    )

    encoded_df = raw_df.copy()
    encoded_df[["Type"]] = models["ordinal_encoder"].transform(raw_df[["Type"]])

    scaled_arr = models["scaler"].transform(encoded_df)
    scaled_df = pd.DataFrame(scaled_arr, columns=FEATURE_COLUMNS)
    return raw_df, scaled_df


def predict_row(
    row: dict[str, Any] | pd.DataFrame,
    models: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Predict failure probability (Stage 1) and failure type (Stage 2) using loaded models."""
    if not models or not models.get("loaded"):
        raise ModelLoadError("Models are not loaded.")

    _, scaled_df = preprocess_row(row, models)

    threshold = float(models.get("threshold", FAILURE_THRESHOLD))
    stage1_probs = models["stage1_model"].predict_proba(scaled_df)
    failure_probability = round(float(stage1_probs[0, 1]), 4)

    failure_predicted = failure_probability >= threshold
    is_borderline = abs(failure_probability - threshold) <= BORDERLINE_MARGIN

    if failure_predicted:
        status = "BORDERLINE" if is_borderline else "FAILURE"
    else:
        status = "BORDERLINE" if is_borderline else "OK"

    if failure_predicted:
        stage2_probs = models["stage2_model"].predict_proba(scaled_df)[0]
        ranked_indices = stage2_probs.argsort()[::-1]
        best_idx = int(ranked_indices[0])
        confidence = round(float(stage2_probs[best_idx]), 4)
        failure_type = str(models["stage2_label_encoder"].inverse_transform([best_idx])[0])
        if len(ranked_indices) > 1:
            second_idx = int(ranked_indices[1])
            second_type = str(models["stage2_label_encoder"].inverse_transform([second_idx])[0])
            second_confidence = round(float(stage2_probs[second_idx]), 4)
        else:
            second_type = None
            second_confidence = None
        low_confidence = confidence < LOW_CONFIDENCE_CUTOFF
        stage2_class_index = best_idx
    else:
        failure_type = None
        confidence = None
        second_type = None
        second_confidence = None
        low_confidence = False
        stage2_class_index = None

    return {
        "failure_probability": failure_probability,
        "threshold": round(threshold, 4),
        "status": status,
        "failure_predicted": failure_predicted,
        "failure_type": failure_type,
        "confidence": confidence,
        "second_type": second_type,
        "second_confidence": second_confidence,
        "low_confidence": low_confidence,
        "stage2_class_index": stage2_class_index,
        "is_stub": False,
    }
