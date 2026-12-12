"""Gemini-powered maintenance explanation pipeline with validation, grounding, and template fallback."""

from __future__ import annotations

import json
import math
import re
import time
from pathlib import Path
from typing import Any

from config import BORDERLINE_MARGIN, LOW_CONFIDENCE_CUTOFF

_ROOT_DIR = Path(__file__).resolve().parent.parent
_PROMPTS_DIR = _ROOT_DIR / "prompts"

VERIFICATION_NOTE = (
    "This advice is an automatically generated suggestion based on model predictions. "
    "Please have a qualified technician verify it before acting."
)

_SAFETY_STEP = "Isolate or slow the machine and follow the site safety procedure."
_ROUTINE_STEPS = [
    "Continue normal monitoring of temperature, speed, torque and tool wear",
    "Check the cooling system and the tool condition at the next routine inspection",
    "Record these readings so they can be compared with later ones",
]
_ROUTINE_PREVENTION = [
    "Replace tools on schedule before they are worn out",
    "Keep the cooling system clean",
]

_SYSTEM_PROMPT = (_PROMPTS_DIR / "system_prompt.txt").read_text(encoding="utf-8").strip()
_GENERAL_NOTES = (_PROMPTS_DIR / "general_notes.txt").read_text(encoding="utf-8").strip()
_CASE_INSTRUCTIONS: dict[str, str] = json.loads(
    (_PROMPTS_DIR / "case_instructions.json").read_text(encoding="utf-8")
)
_DOMAIN_NOTES: dict[str, dict[str, Any]] = json.loads(
    (_PROMPTS_DIR / "domain_notes.json").read_text(encoding="utf-8")
)
_GENAI_SETTINGS: dict[str, Any] = json.loads(
    (_PROMPTS_DIR / "genai_settings.json").read_text(encoding="utf-8")
)

_NUMBER_RE = re.compile(r"(?<![A-Za-z0-9_.])\d[\d,]*(?:\.\d+)?")


def _extract_numbers(text: str) -> list[float]:
    return [float(m.replace(",", "")) for m in _NUMBER_RE.findall(text)]


_NOTES_NUMBERS: list[float] = _extract_numbers(
    _GENERAL_NOTES + "\n" + json.dumps(_DOMAIN_NOTES)
)


def _format_int_or_float(val: Any) -> int | float:
    num = float(val)
    if num.is_integer():
        return int(num)
    return num


def _normalize_readings(readings: dict[str, Any]) -> dict[str, Any]:
    return {
        "Type": str(readings.get("Type", readings.get("type", "M"))).strip().upper(),
        "Air temperature K": float(readings.get("Air temperature K", readings.get("air_temp_k"))),
        "Process temperature K": float(readings.get("Process temperature K", readings.get("process_temp_k"))),
        "Rotational speed rpm": _format_int_or_float(
            readings.get("Rotational speed rpm", readings.get("rotational_speed_rpm"))
        ),
        "Torque Nm": float(readings.get("Torque Nm", readings.get("torque_nm"))),
        "Tool wear min": _format_int_or_float(readings.get("Tool wear min", readings.get("tool_wear_min"))),
    }


def _normalize_prediction(prediction: dict[str, Any]) -> dict[str, Any]:
    raw_status = str(prediction.get("status", "OK")).strip()
    is_flagged = bool(prediction.get("failure_predicted")) or raw_status in ("FAILURE", "Failure Predicted")
    status = "Failure Predicted" if is_flagged else "OK"

    failure_type = prediction.get("failure_type")
    if failure_type is None or not is_flagged:
        failure_type = "No Failure"

    type_conf = prediction.get("type_confidence", prediction.get("confidence"))
    second_type = prediction.get("second_type")
    second_conf = prediction.get("second_confidence")

    return {
        "failure_probability": float(prediction["failure_probability"]),
        "threshold": float(prediction["threshold"]),
        "status": status,
        "failure_type": str(failure_type),
        "type_confidence": float(type_conf) if type_conf is not None else None,
        "second_type": str(second_type) if second_type is not None else None,
        "second_confidence": float(second_conf) if second_conf is not None else None,
    }


def compute_calculated_values(readings: dict[str, Any]) -> dict[str, int | float]:
    """Compute derived values for prompt context and explanations."""
    r = _normalize_readings(readings)
    temp_diff = round(float(r["Process temperature K"]) - float(r["Air temperature K"]), 1)
    mech_power_w = round(float(r["Torque Nm"]) * float(r["Rotational speed rpm"]) * 2.0 * math.pi / 60.0)
    wear_x_torque = round(float(r["Tool wear min"]) * float(r["Torque Nm"]))
    return {
        "temp_diff": temp_diff,
        "mech_power_w": int(mech_power_w),
        "wear_x_torque": int(wear_x_torque),
    }


def decide_case(prediction: dict[str, Any]) -> str:
    """Classify prediction into normal, borderline, failure_high_confidence, or failure_low_confidence."""
    p = _normalize_prediction(prediction)
    gap = abs(p["failure_probability"] - p["threshold"])
    if gap <= BORDERLINE_MARGIN:
        return "borderline"
    if p["status"] == "OK":
        return "normal"
    conf = p["type_confidence"]
    if conf is not None and conf < LOW_CONFIDENCE_CUTOFF:
        return "failure_low_confidence"
    return "failure_high_confidence"


def _format_shap_stage(stage_data: dict[str, Any] | None) -> list[str]:
    if not stage_data or not stage_data.get("top_features"):
        return ["Not available"]
    target = stage_data.get("target", "")
    lines: list[str] = []
    for item in stage_data["top_features"]:
        unit = item.get("unit") or ""
        unit_suffix = f" {unit}" if unit else ""
        lines.append(
            f"- {item['feature']} = {item['value']}{unit_suffix} "
            f"({item['direction']} the likelihood of: {target})"
        )
    return lines


def _format_domain_note_block(type_name: str) -> str:
    note = _DOMAIN_NOTES[type_name]
    return "\n".join(
        [
            f"{type_name}:",
            f"- How it arises: {note['how_it_arises']}",
            f"- Likely causes: {'; '.join(note['likely_causes'])}",
            f"- Troubleshooting ideas: {'; '.join(note['troubleshooting'])}",
            f"- Prevention ideas: {'; '.join(note['prevention'])}",
        ]
    )


def build_prompt(
    readings: dict[str, Any],
    prediction: dict[str, Any],
    shap_output: dict[str, Any] | None,
) -> str:
    """Build the exact structured prompt expected by Gemini (matching golden_prompts.json)."""
    r = _normalize_readings(readings)
    p = _normalize_prediction(prediction)
    calc = compute_calculated_values(r)
    case_name = decide_case(p)
    shap_safe = shap_output or {"stage1": None, "stage2": None}

    prob_pct = round(p["failure_probability"] * 100)
    thresh_pct = round(p["threshold"] * 100)

    if p["status"] == "OK":
        stage2_result_line = "- Stage 2: Not run (machine not flagged)"
    else:
        conf_pct = round((p["type_confidence"] or 0.0) * 100)
        if p["second_type"] and p["second_confidence"] is not None:
            sec_pct = round(p["second_confidence"] * 100)
            stage2_result_line = (
                f"- Stage 2: Predicted type: {p['failure_type']} (confidence {conf_pct}%); "
                f"second most likely: {p['second_type']} ({sec_pct}%)"
            )
        else:
            stage2_result_line = f"- Stage 2: Predicted type: {p['failure_type']} (confidence {conf_pct}%)"

    lines: list[str] = [
        "MACHINE READINGS",
        f"- Machine type: {r['Type']}",
        f"- Air temperature: {r['Air temperature K']} K",
        f"- Process temperature: {r['Process temperature K']} K",
        f"- Rotational speed: {r['Rotational speed rpm']} rpm",
        f"- Torque: {r['Torque Nm']} Nm",
        f"- Tool wear: {r['Tool wear min']} min",
        "",
        "CALCULATED VALUES (for explanation only)",
        f"- Temperature difference (K): {calc['temp_diff']:.1f}",
        f"- Mechanical power (W): {calc['mech_power_w']}",
        f"- Tool wear x torque: {calc['wear_x_torque']}",
        "",
        "MODEL RESULT",
        f"- Stage 1 failure probability: {prob_pct}% (flag threshold: {thresh_pct}%), status: {p['status']}",
        stage2_result_line,
        "",
        "WHAT MOST INFLUENCED THE RESULT",
        "Stage 1:",
        *_format_shap_stage(shap_safe.get("stage1")),
        "Stage 2:",
        *_format_shap_stage(shap_safe.get("stage2")),
        "",
        "BACKGROUND NOTES",
        _GENERAL_NOTES,
    ]

    if p["status"] == "OK" or p["failure_type"] not in _DOMAIN_NOTES:
        lines.append("No failure type to describe.")
    else:
        lines.append("")
        lines.append(_format_domain_note_block(p["failure_type"]))
        if (
            case_name == "failure_low_confidence"
            and p["second_type"]
            and p["second_type"] in _DOMAIN_NOTES
        ):
            lines.append("")
            lines.append(_format_domain_note_block(p["second_type"]))
        lines.append("")

    lines.extend(
        [
            "",
            "TASK",
            _CASE_INSTRUCTIONS[case_name],
            "",
            "Answer ONLY with a JSON object with exactly these keys:",
            '"summary": one or two sentences about the status,',
            '"likely_cause": a short paragraph that refers to the actual readings,',
            '"troubleshooting_steps": a list of strings,',
            '"preventive_actions": a list of strings.',
        ]
    )
    return "\n".join(lines)


def _strip_json_fences(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _parse_and_validate(raw_text: str) -> dict[str, Any]:
    cleaned = _strip_json_fences(raw_text)
    payload = json.loads(cleaned)
    if not isinstance(payload, dict):
        raise ValueError("Model response JSON is not an object.")

    required_keys = ("summary", "likely_cause", "troubleshooting_steps", "preventive_actions")
    missing = [k for k in required_keys if k not in payload]
    if missing:
        raise ValueError(f"Model response missing required keys: {', '.join(missing)}")

    for str_key in ("summary", "likely_cause"):
        val = payload[str_key]
        if not isinstance(val, str) or not val.strip():
            raise ValueError(f"Field '{str_key}' must be a non-empty string.")

    steps = payload["troubleshooting_steps"]
    if (
        not isinstance(steps, list)
        or not (3 <= len(steps) <= 5)
        or any(not isinstance(s, str) or not s.strip() for s in steps)
    ):
        raise ValueError("Field 'troubleshooting_steps' must be a list of 3 to 5 non-empty strings.")

    actions = payload["preventive_actions"]
    if (
        not isinstance(actions, list)
        or not (2 <= len(actions) <= 4)
        or any(not isinstance(a, str) or not a.strip() for a in actions)
    ):
        raise ValueError("Field 'preventive_actions' must be a list of 2 to 4 non-empty strings.")

    return {
        "summary": payload["summary"].strip(),
        "likely_cause": payload["likely_cause"].strip(),
        "troubleshooting_steps": [s.strip() for s in steps],
        "preventive_actions": [a.strip() for a in actions],
    }


def _allowed_numbers(
    readings: dict[str, Any],
    prediction: dict[str, Any],
    shap_output: dict[str, Any] | None,
) -> list[float]:
    r = _normalize_readings(readings)
    p = _normalize_prediction(prediction)
    calc = compute_calculated_values(r)

    allowed: list[float] = [
        float(r["Air temperature K"]),
        float(r["Process temperature K"]),
        float(r["Rotational speed rpm"]),
        float(r["Torque Nm"]),
        float(r["Tool wear min"]),
        float(calc["temp_diff"]),
        float(calc["mech_power_w"]),
        float(calc["wear_x_torque"]),
    ]

    for val in (p["failure_probability"], p["threshold"], p["type_confidence"], p["second_confidence"]):
        if val is None:
            continue
        allowed.extend(
            [
                float(val),
                round(val, 2),
                round(val, 3),
                float(round(val * 100)),
                round(val * 100, 1),
            ]
        )

    shap_safe = shap_output or {}
    for stage_key in ("stage1", "stage2"):
        stage = shap_safe.get(stage_key)
        if isinstance(stage, dict):
            for item in stage.get("top_features", []):
                val = item.get("value")
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    allowed.append(float(val))

    allowed.extend(_NOTES_NUMBERS)
    return allowed


def _check_grounding(
    payload: dict[str, Any],
    readings: dict[str, Any],
    prediction: dict[str, Any],
    shap_output: dict[str, Any] | None,
) -> None:
    allowed = _allowed_numbers(readings, prediction, shap_output)
    texts = [
        payload["summary"],
        payload["likely_cause"],
        *payload["troubleshooting_steps"],
        *payload["preventive_actions"],
    ]
    for text in texts:
        for num in _extract_numbers(text):
            if not any(abs(num - ref) <= 0.06 for ref in allowed):
                raise ValueError(f"Ungrounded number {num} found in response: {text!r}")


def _call_gemini(prompt: str, api_key: str) -> str:
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=30_000),
    )
    response = client.models.generate_content(
        model=str(_GENAI_SETTINGS["model_name"]),
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=_SYSTEM_PROMPT,
            temperature=float(_GENAI_SETTINGS["temperature"]),
            max_output_tokens=int(_GENAI_SETTINGS["max_output_tokens"]),
            response_mime_type="application/json",
        ),
    )
    text = getattr(response, "text", None)
    if not text or not str(text).strip():
        raise ValueError("Gemini returned an empty response.")
    return str(text)


def _build_template_fallback(
    readings: dict[str, Any],
    prediction: dict[str, Any],
    case_name: str,
    problem: str | None,
) -> dict[str, Any]:
    p = _normalize_prediction(prediction)
    calc = compute_calculated_values(readings)
    prob_pct = round(p["failure_probability"] * 100, 1)
    thresh_pct = round(p["threshold"] * 100, 1)
    calc_text = (
        f"Current calculated values: temperature difference {calc['temp_diff']:.1f} K, "
        f"mechanical power {calc['mech_power_w']} W, and tool wear x torque {calc['wear_x_torque']}."
    )

    if case_name == "normal":
        summary = f"No failure is predicted (failure probability {prob_pct}%, flag threshold {thresh_pct}%)."
        likely_cause = "No fault is indicated by the current readings."
        steps = list(_ROUTINE_STEPS)
        prevention = list(_ROUTINE_PREVENTION)
    elif case_name == "borderline":
        summary = (
            f"The failure probability ({prob_pct}%) is close to the flag threshold ({thresh_pct}%), "
            "so the result is uncertain and the machine should be watched and inspected soon."
        )
        likely_cause = f"No single cause can be named from these borderline readings. {calc_text}"
        steps = [_SAFETY_STEP, *_ROUTINE_STEPS[:2]]
        prevention = list(_ROUTINE_PREVENTION)
    elif case_name == "failure_low_confidence":
        primary = p["failure_type"] if p["failure_type"] in _DOMAIN_NOTES else "Power Failure"
        secondary = p["second_type"] if p["second_type"] in _DOMAIN_NOTES else "Overstrain Failure"
        c1_pct = round((p["type_confidence"] or 0.0) * 100, 1)
        c2_pct = round((p["second_confidence"] or 0.0) * 100, 1)
        note1 = _DOMAIN_NOTES[primary]
        note2 = _DOMAIN_NOTES[secondary]
        summary = (
            f"A failure is predicted ({prob_pct}% vs {thresh_pct}% threshold), but the failure type is uncertain "
            f"between {primary} ({c1_pct}%) and {secondary} ({c2_pct}%)."
        )
        likely_cause = f"{note1['how_it_arises']} {note2['how_it_arises']} {calc_text}"
        steps = [_SAFETY_STEP, *note1["troubleshooting"][:2], *note2["troubleshooting"][:2]]
        prevention = [*note1["prevention"][:2], *note2["prevention"][:2]]
    else:
        primary = p["failure_type"] if p["failure_type"] in _DOMAIN_NOTES else "Tool Wear Failure"
        c1_pct = round((p["type_confidence"] or 0.0) * 100, 1)
        note = _DOMAIN_NOTES[primary]
        summary = (
            f"{primary} is predicted (failure probability {prob_pct}%, confidence {c1_pct}%)."
        )
        causes_text = "; ".join(note["likely_causes"])
        likely_cause = f"{note['how_it_arises']} {calc_text} Likely causes: {causes_text}."
        steps = [_SAFETY_STEP, *note["troubleshooting"][:4]]
        prevention = list(note["prevention"][:4])

    return {
        "summary": summary,
        "likely_cause": likely_cause,
        "troubleshooting_steps": steps,
        "preventive_actions": prevention,
        "verification_note": VERIFICATION_NOTE,
        "source": "template",
        "case": case_name,
        "problem": problem,
        "notice": problem,
    }


def generate_explanation(
    readings: dict[str, Any],
    prediction: dict[str, Any],
    shap_output: dict[str, Any] | None,
    use_ai: bool = True,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Generate diagnostic narrative via Gemini with validation, grounding, retry, and fallback."""
    case_name = decide_case(prediction)

    if not use_ai:
        return _build_template_fallback(
            readings,
            prediction,
            case_name,
            problem="AI explanations are turned off; using template fallback.",
        )

    if not api_key:
        return _build_template_fallback(
            readings,
            prediction,
            case_name,
            problem="No GEMINI_API_KEY configured; using template fallback.",
        )

    prompt = build_prompt(readings, prediction, shap_output)
    last_error = "Unknown GenAI error."

    for attempt in range(2):
        try:
            raw_text = _call_gemini(prompt, api_key)
            parsed = _parse_and_validate(raw_text)
            _check_grounding(parsed, readings, prediction, shap_output)
            return {
                **parsed,
                "verification_note": VERIFICATION_NOTE,
                "source": "ai",
                "case": case_name,
                "problem": None,
                "notice": None,
            }
        except Exception as exc:
            last_error = str(exc)
            if attempt == 0:
                time.sleep(1)

    return _build_template_fallback(
        readings,
        prediction,
        case_name,
        problem=f"Gemini explanation failed after retry ({last_error}); using template fallback.",
    )
