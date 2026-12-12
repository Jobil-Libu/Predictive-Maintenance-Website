"""FastAPI application wrapping predict.py, explain.py, and genai.py."""

from __future__ import annotations

import io
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:
    pass

from config import (
    CSV_COLUMNS,
    EXAMPLE_PRESETS,
    MODEL_INFO_DATA,
    PRODUCT_TYPES,
    SENSOR_SPECS,
    SIMULATION_PROFILE,
)
from explain import explain_row
from genai import generate_explanation
from predict import ModelLoadError, load_models, predict_row

# In-memory cache for GenAI explanations keyed by normalized readings + AI flag
_GENAI_CACHE: dict[tuple[Any, ...], dict[str, Any]] = {}


def _get_api_key() -> str | None:
    for var in ("GEMINI_API_KEY", "GENAI_API_KEY"):
        val = os.getenv(var, "").strip()
        if val:
            return val
    return None


class SensorInput(BaseModel):
    type: Literal["L", "M", "H"] = "M"
    air_temp_k: float = Field(..., description="Air temperature in Kelvin")
    process_temp_k: float = Field(..., description="Process temperature in Kelvin")
    rotational_speed_rpm: float = Field(..., description="Rotational speed in rpm")
    torque_nm: float = Field(..., description="Torque in Nm")
    tool_wear_min: float = Field(..., description="Tool wear in minutes")


class PredictRequest(SensorInput):
    use_ai: bool = True
    force_regenerate: bool = False


def compute_input_warnings(readings: dict[str, Any]) -> list[str]:
    """Return non-blocking validation warnings for out-of-range or inverted temperatures."""
    warnings: list[str] = []
    for key, spec in SENSOR_SPECS.items():
        val = float(readings[key])
        if val < spec["min"] or val > spec["max"]:
            warnings.append(
                f"{spec['label']} ({val} {spec['unit']}) is outside the training range "
                f"[{spec['min']}, {spec['max']} {spec['unit']}]; predictions may be unreliable."
            )
    if float(readings["process_temp_k"]) < float(readings["air_temp_k"]):
        warnings.append(
            "Process temperature is below air temperature, which is physically atypical for this process."
        )
    return warnings


def _cache_key(
    readings: dict[str, Any],
    prediction: dict[str, Any],
    shap_output: dict[str, Any],
) -> str:
    return json.dumps(
        {
            "readings": {
                "type": readings["type"],
                "air_temp_k": round(float(readings["air_temp_k"]), 3),
                "process_temp_k": round(float(readings["process_temp_k"]), 3),
                "rotational_speed_rpm": round(float(readings["rotational_speed_rpm"]), 3),
                "torque_nm": round(float(readings["torque_nm"]), 3),
                "tool_wear_min": round(float(readings["tool_wear_min"]), 3),
            },
            "prediction": prediction,
            "shap": shap_output,
        },
        sort_keys=True,
        default=str,
    )


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    try:
        app_instance.state.models = load_models()
        app_instance.state.model_error = None
    except ModelLoadError as exc:
        app_instance.state.models = None
        app_instance.state.model_error = str(exc)
    except Exception as exc:  # pragma: no cover - defensive startup guard
        app_instance.state.models = None
        app_instance.state.model_error = f"Unexpected model load failure: {exc}"
    yield


app = FastAPI(
    title="AI-Based Predictive Maintenance System API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _require_models() -> dict[str, Any]:
    if app.state.model_error or not app.state.models:
        detail = app.state.model_error or "Model artifacts are not loaded."
        raise HTTPException(
            status_code=503,
            detail=f"Models unavailable: {detail} Check MODEL_DIR and restart the server.",
        )
    return app.state.models


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok" if app.state.models else "degraded",
        "models_loaded": bool(app.state.models),
        "model_error": app.state.model_error,
        "api_key_found": _get_api_key() is not None,
        "is_stub": bool(app.state.models.get("is_stub")) if app.state.models else True,
    }


@app.get("/api/metadata")
def metadata() -> dict[str, Any]:
    return {
        "product_types": PRODUCT_TYPES,
        "sensors": SENSOR_SPECS,
        "presets": EXAMPLE_PRESETS,
        "api_key_found": _get_api_key() is not None,
        "models_loaded": bool(app.state.models),
        "model_error": app.state.model_error,
        "is_stub": bool(app.state.models.get("is_stub")) if app.state.models else True,
    }


@app.get("/api/model-info")
def model_info() -> dict[str, Any]:
    data = dict(MODEL_INFO_DATA)
    if app.state.models and "threshold" in app.state.models:
        data["threshold"] = round(float(app.state.models["threshold"]), 4)
    return data


@app.get("/api/simulation-profile")
def simulation_profile() -> dict[str, Any]:
    return SIMULATION_PROFILE


@app.post("/api/predict")
def predict(req: PredictRequest) -> dict[str, Any]:
    models = _require_models()
    readings = req.model_dump(exclude={"use_ai", "force_regenerate"})
    warnings = compute_input_warnings(readings)

    try:
        prediction = predict_row(readings, models=models)
        shap_output = explain_row(readings, prediction, models=models)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction pipeline error: {exc}") from exc

    key = _cache_key(readings, prediction, shap_output)
    cached = False
    if req.use_ai and not req.force_regenerate and key in _GENAI_CACHE:
        genai_output = _GENAI_CACHE[key]
        cached = True
    else:
        api_key = _get_api_key()
        try:
            genai_output = generate_explanation(
                readings=readings,
                prediction=prediction,
                shap_output=shap_output,
                use_ai=req.use_ai,
                api_key=api_key,
            )
        except Exception as exc:
            # Never crash the prediction response on an LLM API failure
            genai_output = generate_explanation(
                readings=readings,
                prediction=prediction,
                shap_output=shap_output,
                use_ai=False,
                api_key=None,
            )
            reason = f"GenAI call failed: {exc}"
            genai_output["problem"] = reason
            genai_output["notice"] = reason
        if genai_output.get("source") == "ai":
            _GENAI_CACHE[key] = genai_output

    return {
        "inputs": readings,
        "warnings": warnings,
        "prediction": prediction,
        "shap": shap_output,
        "genai": genai_output,
        "cached": cached,
    }


@app.get("/api/batch/template")
def batch_template() -> PlainTextResponse:
    sample_rows = [
        EXAMPLE_PRESETS["Normal"]["inputs"],
        EXAMPLE_PRESETS["Heat"]["inputs"],
        EXAMPLE_PRESETS["Overstrain"]["inputs"],
    ]
    df = pd.DataFrame(sample_rows, columns=CSV_COLUMNS)
    csv_text = df.to_csv(index=False)
    return PlainTextResponse(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="predictive_maintenance_template.csv"'},
    )


@app.post("/api/batch")
async def batch_predict(
    file: UploadFile = File(...),
    use_ai: bool = Form(default=True),
) -> dict[str, Any]:
    models = _require_models()

    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    try:
        df = pd.read_csv(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse CSV file: {exc}") from exc

    if df.empty:
        raise HTTPException(status_code=400, detail="CSV contains headers but zero data rows.")

    missing_cols = [col for col in CSV_COLUMNS if col not in df.columns]
    if missing_cols:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required columns: {', '.join(missing_cols)}. Expected: {', '.join(CSV_COLUMNS)}.",
        )

    if len(df) > 500:
        raise HTTPException(
            status_code=400,
            detail="Batch limit is 500 rows per upload to keep diagnostics responsive.",
        )

    results: list[dict[str, Any]] = []
    api_key = _get_api_key()
    summary = {"total": 0, "ok": 0, "borderline": 0, "failure": 0, "by_type": {}}

    for idx, row in df.iterrows():
        row_num = int(idx) + 1
        try:
            machine_type = str(row["type"]).strip().upper()
            if machine_type not in PRODUCT_TYPES:
                raise ValueError(f"Invalid type '{row['type']}'; expected one of L, M, H.")
            readings = {
                "type": machine_type,
                "air_temp_k": float(row["air_temp_k"]),
                "process_temp_k": float(row["process_temp_k"]),
                "rotational_speed_rpm": float(row["rotational_speed_rpm"]),
                "torque_nm": float(row["torque_nm"]),
                "tool_wear_min": float(row["tool_wear_min"]),
            }
            for k, v in readings.items():
                if k != "type" and pd.isna(v):
                    raise ValueError(f"Column '{k}' contains a missing/NaN value.")
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Row {row_num} validation failed: {exc}",
            ) from exc

        warnings = compute_input_warnings(readings)
        prediction = predict_row(readings, models=models)
        shap_output = explain_row(readings, prediction, models=models)
        genai_output = generate_explanation(
            readings=readings,
            prediction=prediction,
            shap_output=shap_output,
            use_ai=use_ai,
            api_key=api_key,
        )

        status_key = prediction["status"].lower()
        summary["total"] += 1
        summary[status_key] = summary.get(status_key, 0) + 1
        if prediction["failure_type"]:
            ftype = prediction["failure_type"]
            summary["by_type"][ftype] = summary["by_type"].get(ftype, 0) + 1

        results.append(
            {
                "row_index": row_num,
                "inputs": readings,
                "warnings": warnings,
                "prediction": prediction,
                "shap": shap_output,
                "genai": genai_output,
            }
        )

    return {"summary": summary, "rows": results}


# Optional single-server serving if `frontend/dist` has been built
_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST_DIR.exists():
    assets_dir = _DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        target = _DIST_DIR / full_path
        if full_path and target.is_file():
            return FileResponse(target)
        return FileResponse(_DIST_DIR / "index.html")
