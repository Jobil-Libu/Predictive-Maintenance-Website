"""Tests verifying backend config, /api/metadata, and /api/model-info match exported JSON files."""

from __future__ import annotations

import asyncio
import json
import re
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
DATA_DIR = ROOT_DIR / "data"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app as app_mod  # noqa: E402
import config as config_mod  # noqa: E402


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


def test_metadata_matches_json_files(loaded_backend) -> None:
    sim_profile = json.loads((DATA_DIR / "simulation_profile.json").read_text(encoding="utf-8"))
    presets_json = json.loads((DATA_DIR / "presets.json").read_text(encoding="utf-8"))

    meta = app_mod.metadata()

    col_by_key = {
        "air_temp_k": "Air temperature K",
        "process_temp_k": "Process temperature K",
        "rotational_speed_rpm": "Rotational speed rpm",
        "torque_nm": "Torque Nm",
        "tool_wear_min": "Tool wear min",
    }
    for key, col in col_by_key.items():
        assert meta["sensors"][key]["min"] == pytest.approx(sim_profile["all_rows"][col]["min"])
        assert meta["sensors"][key]["max"] == pytest.approx(sim_profile["all_rows"][col]["max"])

    expected_names = [item["name"] for item in presets_json]
    assert list(meta["presets"].keys()) == expected_names
    for item in presets_json:
        preset = meta["presets"][item["name"]]
        assert preset["pipeline_correct"] is item["pipeline_correct"]
        assert preset["predicted_type"] == item["predicted_type"]
        vals = item["values"]
        assert preset["inputs"] == {
            "type": str(vals["Type"]).strip().upper(),
            "air_temp_k": float(vals["Air temperature K"]),
            "process_temp_k": float(vals["Process temperature K"]),
            "rotational_speed_rpm": float(vals["Rotational speed rpm"]),
            "torque_nm": float(vals["Torque Nm"]),
            "tool_wear_min": float(vals["Tool wear min"]),
        }


def test_model_info_matches_json_file(loaded_backend) -> None:
    model_info_json = json.loads((DATA_DIR / "model_info.json").read_text(encoding="utf-8"))
    resp = app_mod.model_info()

    for section in ("settings", "stage1", "stage2", "end_to_end"):
        assert resp[section] == model_info_json[section]

    assert loaded_backend.models["threshold"] == pytest.approx(model_info_json["settings"]["threshold"], abs=1e-6)


def test_missing_or_invalid_data_file_fails_clearly(tmp_path: Path) -> None:
    missing = tmp_path / "missing.json"
    with pytest.raises(RuntimeError, match="missing.json"):
        config_mod._load_json(missing)

    broken = tmp_path / "broken.json"
    broken.write_text("{not valid json", encoding="utf-8")
    with pytest.raises(RuntimeError, match="broken.json"):
        config_mod._load_json(broken)


def test_no_duplicate_threshold_margin_or_cutoff_in_backend() -> None:
    pattern = re.compile(r"\b(0\.5395\d*|0\.08|0\.65)\b")
    matches: list[str] = []
    for py_file in sorted(BACKEND_DIR.glob("*.py")):
        for lineno, line in enumerate(py_file.read_text(encoding="utf-8").splitlines(), start=1):
            if pattern.search(line):
                matches.append(f"{py_file.name}:{lineno}: {line.strip()}")
    assert not matches, "Found hardcoded threshold/margin/cutoff literals:\n" + "\n".join(matches)
