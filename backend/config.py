"""Shared configuration, training bounds, presets, and model-info metadata loaded from data/."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_ROOT_DIR = Path(__file__).resolve().parent.parent
_DATA_DIR = _ROOT_DIR / "data"

_MODEL_INFO_PATH = _DATA_DIR / "model_info.json"
_SIMULATION_PROFILE_PATH = _DATA_DIR / "simulation_profile.json"
_PRESETS_PATH = _DATA_DIR / "presets.json"


def _load_json(path: Path) -> Any:
    if not path.exists():
        raise RuntimeError(f"Missing required data file: {path}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Invalid JSON in required data file {path}: {exc}") from exc


def _require_mapping(obj: Any, key: str, source: Path) -> dict[str, Any]:
    if not isinstance(obj, dict) or key not in obj or not isinstance(obj[key], dict):
        raise RuntimeError(f"Invalid structure in {source}: missing object key '{key}'.")
    return obj[key]


def _require_number(obj: dict[str, Any], key: str, source: Path, context: str) -> float:
    if key not in obj or not isinstance(obj[key], (int, float)) or isinstance(obj[key], bool):
        raise RuntimeError(f"Invalid structure in {source}: missing numeric '{context}.{key}'.")
    return float(obj[key])


_MODEL_INFO = _load_json(_MODEL_INFO_PATH)
_SETTINGS = _require_mapping(_MODEL_INFO, "settings", _MODEL_INFO_PATH)

FAILURE_THRESHOLD = _require_number(_SETTINGS, "threshold", _MODEL_INFO_PATH, "settings")
BORDERLINE_MARGIN = _require_number(_SETTINGS, "borderline_margin", _MODEL_INFO_PATH, "settings")
LOW_CONFIDENCE_CUTOFF = _require_number(_SETTINGS, "low_confidence_cutoff", _MODEL_INFO_PATH, "settings")

FEATURE_COLUMNS = [
    "Type",
    "Air temperature K",
    "Process temperature K",
    "Rotational speed rpm",
    "Torque Nm",
    "Tool wear min",
]

FEATURE_META: dict[str, dict[str, str]] = {
    "Type": {"key": "type", "label": "Machine type", "unit": ""},
    "Air temperature K": {"key": "air_temp_k", "label": "Air temperature", "unit": "K"},
    "Process temperature K": {"key": "process_temp_k", "label": "Process temperature", "unit": "K"},
    "Rotational speed rpm": {"key": "rotational_speed_rpm", "label": "Rotational speed", "unit": "rpm"},
    "Torque Nm": {"key": "torque_nm", "label": "Torque", "unit": "Nm"},
    "Tool wear min": {"key": "tool_wear_min", "label": "Tool wear", "unit": "min"},
}

_SIMULATION_PROFILE = _load_json(_SIMULATION_PROFILE_PATH)
SIMULATION_PROFILE: dict[str, Any] = _SIMULATION_PROFILE
_ALL_ROWS_PROFILE = _require_mapping(_SIMULATION_PROFILE, "all_rows", _SIMULATION_PROFILE_PATH)

_SENSOR_DEFINITIONS: list[tuple[str, str, str, str, float | int, float | int]] = [
    ("air_temp_k", "Air temperature K", "Air Temperature", "K", 0.1, 300.0),
    ("process_temp_k", "Process temperature K", "Process Temperature", "K", 0.1, 310.0),
    ("rotational_speed_rpm", "Rotational speed rpm", "Rotational Speed", "rpm", 1, 1500),
    ("torque_nm", "Torque Nm", "Torque", "Nm", 0.1, 40.0),
    ("tool_wear_min", "Tool wear min", "Tool Wear", "min", 1, 100),
]

SENSOR_SPECS: dict[str, dict[str, Any]] = {}
for _key, _col, _label, _unit, _step, _default in _SENSOR_DEFINITIONS:
    _bounds = _require_mapping(_ALL_ROWS_PROFILE, _col, _SIMULATION_PROFILE_PATH)
    _min_val = _require_number(_bounds, "min", _SIMULATION_PROFILE_PATH, f"all_rows.{_col}")
    _max_val = _require_number(_bounds, "max", _SIMULATION_PROFILE_PATH, f"all_rows.{_col}")
    SENSOR_SPECS[_key] = {
        "label": _label,
        "unit": _unit,
        "min": int(_min_val) if _step == 1 and _min_val.is_integer() else _min_val,
        "max": int(_max_val) if _step == 1 and _max_val.is_integer() else _max_val,
        "step": _step,
        "default": _default,
    }

PRODUCT_TYPES = ["L", "M", "H"]

_PRESET_COPY: dict[str, tuple[str, str]] = {
    "Normal": (
        "Normal Operation",
        "Balanced thermal delta, moderate torque, and healthy tool wear.",
    ),
    "Heat": (
        "Heat Dissipation Failure",
        "Elevated air temp with narrow process-to-air temperature differential.",
    ),
    "Power": (
        "Power Failure",
        "Extreme mechanical load pushing electrical/shaft power past limits.",
    ),
    "Overstrain": (
        "Overstrain Failure",
        "High torque combined with advanced tool wear on low-grade stock.",
    ),
    "Tool Wear": (
        "Tool Wear Failure",
        "Near-end-of-life cutting tool despite nominal speed and torque.",
    ),
}

_PRESETS_RAW = _load_json(_PRESETS_PATH)
if not isinstance(_PRESETS_RAW, list) or not _PRESETS_RAW:
    raise RuntimeError(f"Invalid structure in {_PRESETS_PATH}: expected a non-empty list.")

EXAMPLE_PRESETS: dict[str, dict[str, Any]] = {}
for _item in _PRESETS_RAW:
    if not isinstance(_item, dict) or "name" not in _item or "values" not in _item:
        raise RuntimeError(f"Invalid preset entry in {_PRESETS_PATH}: missing 'name' or 'values'.")
    _name = str(_item["name"])
    _vals = _item["values"]
    if not isinstance(_vals, dict):
        raise RuntimeError(f"Invalid preset entry '{_name}' in {_PRESETS_PATH}: 'values' must be an object.")
    for _col in FEATURE_COLUMNS:
        if _col not in _vals:
            raise RuntimeError(f"Invalid preset entry '{_name}' in {_PRESETS_PATH}: missing '{_col}'.")
    _label, _desc = _PRESET_COPY.get(_name, (_name, ""))
    EXAMPLE_PRESETS[_name] = {
        "label": _label,
        "description": _desc,
        "pipeline_correct": bool(_item.get("pipeline_correct", False)),
        "predicted_type": str(_item.get("predicted_type", "")),
        "inputs": {
            "type": str(_vals["Type"]).strip().upper(),
            "air_temp_k": float(_vals["Air temperature K"]),
            "process_temp_k": float(_vals["Process temperature K"]),
            "rotational_speed_rpm": float(_vals["Rotational speed rpm"]),
            "torque_nm": float(_vals["Torque Nm"]),
            "tool_wear_min": float(_vals["Tool wear min"]),
        },
    }

CSV_COLUMNS = [
    "type",
    "air_temp_k",
    "process_temp_k",
    "rotational_speed_rpm",
    "torque_nm",
    "tool_wear_min",
]


def _build_model_info_data(raw: dict[str, Any]) -> dict[str, Any]:
    stage1 = _require_mapping(raw, "stage1", _MODEL_INFO_PATH)
    stage2 = _require_mapping(raw, "stage2", _MODEL_INFO_PATH)
    end_to_end = _require_mapping(raw, "end_to_end", _MODEL_INFO_PATH)
    s1_cm = _require_mapping(stage1, "confusion_matrix", _MODEL_INFO_PATH)
    s1_test = _require_mapping(stage1, "tuned_threshold_test", _MODEL_INFO_PATH)

    selected_s1 = str(stage1.get("selected_model", ""))
    selected_s2 = str(stage2.get("selected_model", ""))

    stage1_comparison = [
        {
            "model": row["Model"],
            "f1": row["F1 Score"],
            "recall": row["Recall"],
            "precision": row["Precision"],
            "roc_auc": row["ROC-AUC"],
            "selected": row["Model"] == selected_s1,
        }
        for row in stage1.get("comparison", [])
    ]

    stage2_comparison = [
        {
            "model": row["Model"],
            "macro_f1": row["Test Macro-F1"],
            "accuracy": row["Test Accuracy"],
            "tool_wear_f1": row["Recall - Tool Wear"],
            "selected": row["Model"] == selected_s2,
        }
        for row in stage2.get("comparison", [])
    ]

    per_class = end_to_end.get("per_class", {})
    tool_wear_f1 = per_class.get("Tool Wear Failure", {}).get("f1-score", 0.0)

    data = dict(raw)
    data.update(
        {
            # Legacy keys kept for current ModelInfoPage.tsx until updated
            "threshold": FAILURE_THRESHOLD,
            "threshold_rationale": (
                f"Calibrated at {FAILURE_THRESHOLD:.4f} (from stage1_threshold.pkl) to balance "
                "failure recall against false-alarm rates on the validation split."
            ),
            "low_confidence_cutoff": LOW_CONFIDENCE_CUTOFF,
            "selected_stage1_model": f"{selected_s1} Classifier (stage1_final_model.json)",
            "selected_stage2_model": f"{selected_s2} — Balanced (stage2_final_model.pkl)",
            "stage1_comparison": stage1_comparison,
            "stage2_comparison": stage2_comparison,
            "end_to_end_metrics": [
                {
                    "label": "Stage 1 Failure Recall",
                    "value": f"{float(s1_test['recall']) * 100:.1f}%",
                    "note": "Tuned threshold on test split",
                },
                {
                    "label": "Stage 1 Precision",
                    "value": f"{float(s1_test['precision']) * 100:.1f}%",
                    "note": "Tuned threshold on test split",
                },
                {
                    "label": "Stage 2 Type Accuracy",
                    "value": f"{float(end_to_end['stage2_accuracy_on_caught']) * 100:.1f}%",
                    "note": "On Stage 1 caught failures",
                },
                {
                    "label": "Weakest Class (Tool Wear F1)",
                    "value": f"{float(tool_wear_f1):.2f}",
                    "note": "End-to-end test split",
                },
            ],
            "confusion_matrices": {
                "stage1_labels": s1_cm["labels"],
                "stage1_matrix": s1_cm["matrix"],
                "stage2_labels": end_to_end["labels"],
                "stage2_matrix": end_to_end["confusion_matrix"],
            },
            "limitations": [
                {
                    "title": "Missed Failures Remain Possible",
                    "detail": (
                        "No threshold catches 100% of failures; borderline readings near the "
                        "decision boundary still require human inspection."
                    ),
                },
                {
                    "title": "Synthetic Benchmark Data",
                    "detail": (
                        "Models are trained on a synthetic industrial dataset rather than live "
                        "factory telemetry, so real-world sensor drift is not represented."
                    ),
                },
                {
                    "title": "Small Failure Test Set",
                    "detail": (
                        "Failure events represent a small minority of rows, making per-class "
                        "metrics sensitive to small sample counts."
                    ),
                },
                {
                    "title": "Tool Wear Is the Weakest Class",
                    "detail": (
                        "Tool Wear Failures overlap with normal high-wear runs and have the "
                        "fewest training examples, yielding lower recall and confidence."
                    ),
                },
            ],
        }
    )
    return data


MODEL_INFO_DATA: dict[str, Any] = _build_model_info_data(_MODEL_INFO)
