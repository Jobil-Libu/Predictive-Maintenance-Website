"""Manual live check script making a single Gemini call using GEMINI_API_KEY from .env."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
GOLDEN_PATH = ROOT_DIR / "prompts" / "golden_prompts.json"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from genai import generate_explanation  # noqa: E402


def main() -> None:
    load_dotenv(ROOT_DIR / ".env")
    api_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GENAI_API_KEY") or "").strip()
    if not api_key:
        raise SystemExit("GEMINI_API_KEY is not set in .env")

    golden = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
    sample = golden[2]  # failure_high_confidence

    result = generate_explanation(
        readings=sample["readings"],
        prediction=sample["prediction"],
        shap_output=sample["shap"],
        use_ai=True,
        api_key=api_key,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
