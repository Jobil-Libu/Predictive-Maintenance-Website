"""Verify ModelInfoPage renders all data/model_info.json tables and contains no placeholders."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"


def test_no_placeholder_or_todo_in_model_info_page() -> None:
    page_text = (FRONTEND_DIR / "src" / "pages" / "ModelInfoPage.tsx").read_text(encoding="utf-8")
    assert not re.search(r"placeholder|todo", page_text, re.IGNORECASE)


def test_model_info_page_renders_all_tables_and_plots() -> None:
    proc = subprocess.run(
        ["node", str(FRONTEND_DIR / "scripts" / "verify_model_info.mjs")],
        cwd=str(FRONTEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"STDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
