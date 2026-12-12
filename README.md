# AI-Based Predictive Maintenance System with GenAI

**Team:** Jobil Luke Libu, Jisha Franklin, Anjima S M, Sruthy M S

A two-stage predictive maintenance dashboard built with **FastAPI** (ML / SHAP / Gemini GenAI backend) and **React + TypeScript + Vite + Tailwind CSS** (frontend).

---

## Architecture

1. **Stage 1 (`models/stage1_final_model.json`)**: Binary `XGBClassifier` screening telemetry rows for failure probability against the calibrated threshold (`models/stage1_threshold.pkl` / `data/model_info.json`).
2. **Stage 2 (`models/stage2_final_model.pkl`)**: Balanced `LogisticRegression` classifying flagged rows into `Heat Dissipation Failure`, `Overstrain Failure`, `Power Failure`, or `Tool Wear Failure` (with top-2 probabilities).
3. **Explainability (`backend/explain.py`)**: Native XGBoost TreeSHAP (`pred_contribs=True`) for Stage 1 and baseline-centered LinearSHAP (`models/background_stage2.pkl`) for Stage 2.
4. **GenAI (`backend/genai.py`)**: `google-genai` (`gemini-3.5-flash`) with strict JSON validation, numeric grounding check, single retry, and deterministic template fallback.

---

## Library Versions (`data/versions.json`)

Trained in Google Colab (`python 3.13.18`) and pinned in `backend/requirements.txt` (verified on Windows Python `3.12.10`):

- `scikit-learn==1.6.1`
- `xgboost==3.4.1`
- `pandas==2.2.3`
- `numpy==2.4.6`
- `joblib==1.6.0`
- `google-genai==3.9.0` (plus `fastapi`, `uvicorn[standard]`, `pydantic`, `python-dotenv`, `python-multipart`)

---

## Folder Layout

```text
.
├── .env.example
├── .gitignore
├── README.md
├── backend/
│   ├── app.py              # FastAPI server, .env loading, caching, API routes, SPA static serving
│   ├── config.py           # Loads settings, bounds, presets, and model_info from data/*.json
│   ├── explain.py          # Stage 1 TreeSHAP & Stage 2 LinearSHAP
│   ├── genai.py            # Gemini API integration, prompt builder, grounding, template fallback
│   ├── predict.py          # Model loading, threshold parity check, preprocessing, Stage 1 & 2 inference
│   └── requirements.txt    # Pinned Python dependencies
├── data/                   # Exported JSON configuration, bounds, presets, and evaluation metrics
├── frontend/               # React + TypeScript + Vite + Tailwind CSS UI (and public/plots/)
├── models/                 # Trained ML models, encoders, scaler, threshold, and SHAP backgrounds
├── prompts/                # Read-only GenAI system prompt, instructions, domain notes, golden prompts
├── scripts/
│   └── genai_live_check.py # Manual script to test one live Gemini API call using .env
└── tests/                  # Pytest suites and parity/SHAP reference datasets
```

---

## File-by-File Reference

### `models/`
- `ordinal_encoder.pkl` — Fitted `OrdinalEncoder` mapping `Type` (`L`, `M`, `H`).
- `scaler.pkl` — Fitted `StandardScaler` for the 6 model input columns.
- `stage1_final_model.json` — Portable XGBoost JSON export of Stage 1 `XGBClassifier` (loaded by `backend/predict.py`).
- `stage1_final_model.pkl` — Original Colab pickle kept untouched on disk (no longer loaded).
- `stage1_threshold.pkl` — Calibrated Stage 1 decision threshold (`0.5395323`).
- `stage2_final_model.pkl` — Fitted Stage 2 `LogisticRegression(class_weight='balanced')`.
- `stage2_label_encoder.pkl` — `LabelEncoder` mapping Stage 2 class indices to failure mode names.
- `background_stage1.pkl` — Scaled background DataFrame exported from the Stage 1 SHAP notebook.
- `background_stage2.pkl` — Scaled failure-row DataFrame whose column mean is used as the Stage 2 LinearSHAP baseline.

### `data/`
- `model_info.json` — Threshold/margin/cutoff `settings`, Stage 1 & 2 model comparison tables, confusion matrices, and end-to-end per-class metrics.
- `presets.json` — 5 example presets (`Normal`, `Heat`, `Power`, `Overstrain`, `Tool Wear`) with raw `values`, `pipeline_correct`, and `predicted_type`.
- `simulation_profile.json` — Feature summary statistics (`all_rows`, `normal_rows`, `failure_rows`, correlations); `all_rows` `min`/`max` populate `SENSOR_SPECS`.
- `versions.json` — Exact library versions from the Colab training environment.

### `prompts/`
- `system_prompt.txt` — System instruction enforcing grounded, plain-language operator guidance.
- `case_instructions.json` — Task instructions per case (`normal`, `borderline`, `failure_high_confidence`, `failure_low_confidence`).
- `domain_notes.json` — Domain notes (`how_it_arises`, `likely_causes`, `troubleshooting`, `prevention`) for all 4 failure types.
- `general_notes.txt` — Shared explanation framing added to every prompt.
- `genai_settings.json` — Gemini `model_name`, `temperature`, `max_output_tokens`, `borderline_margin`, and `low_confidence_cutoff`.
- `golden_prompts.json` — 4 golden test cases with expected exact prompt strings.

### `tests/`
- `test_config.py` — Verifies `/api/metadata` and `/api/model-info` match `data/*.json`, startup fails clearly on missing/invalid JSON, and no duplicate threshold/margin/cutoff literals exist.
- `test_parity.py` — Runs all 1,995 rows of `tests/data/parity_test_rows.csv` through `app.predict()` and checks probability, flag, type, and confidence parity.
- `test_shap_reference.py` — Compares `explain_row()` against all 14 rows of `tests/data/shap_reference.json`.
- `test_genai.py` — Mocked unit tests for `build_prompt()`, valid AI parsing, retry/fallback on bad JSON/steps/invented numbers, no-key/off behavior, and template grounding.
- `test_model_info_page.py` — Checks `ModelInfoPage.tsx` contains no `placeholder`/`TODO` text and renders all tables and plots via Vite SSR (`frontend/scripts/verify_model_info.mjs`).
- `data/parity_test_rows.csv` — 1,995 notebook evaluation rows used by `test_parity.py`.
- `data/shap_reference.json` — 14 notebook reference rows with expected Stage 1 & Stage 2 SHAP outputs.

---

## Setup & Run

### 1. Prerequisites
- **Python 3.12**
- **Node.js 18+ LTS** (`npm`)

### 2. Environment Variables
Copy `.env.example` to `.env` in the project root and set your Gemini API key (`.env` is gitignored):

```powershell
Copy-Item .env.example .env
```

Set `GEMINI_API_KEY=...` in `.env` (if omitted, the app uses the deterministic template fallback).

### 3. Backend (FastAPI)
From the project root in Windows PowerShell:

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt pytest
cd backend
.\.venv\Scripts\uvicorn app:app --reload --port 8000
```

### 4. Frontend (React + Vite)
In a second terminal at the project root:

```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** (Vite proxies `/api/*` to `http://127.0.0.1:8000`).

To build the production bundle (served automatically by `backend/app.py` at **http://localhost:8000**):

```powershell
cd frontend
npm run build
```

### 5. Run Tests
From the project root:

```powershell
.\backend\.venv\Scripts\python.exe -m pytest -v tests
```

Optional live Gemini check (uses `GEMINI_API_KEY` from `.env`):

```powershell
.\backend\.venv\Scripts\python.exe scripts\genai_live_check.py
```

---

## Limitations & Safety Disclaimer
- Trained on a synthetic predictive maintenance benchmark (not live factory telemetry).
- All AI-generated or template troubleshooting and preventive guidance must be **verified by a qualified technician** before taking physical maintenance action.
