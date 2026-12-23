import hashlib
import json
import re
from pathlib import Path
from typing import List, Dict, Any

from pipelines.sanitize import sanitize_text


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def parse_prd_markdown(
    file_path: Path, service_code: str = "mint-service"
) -> List[Dict[str, Any]]:
    """Memecah PRD Markdown berdasarkan heading H2 (##) agar konteks aturan bisnis utuh."""
    raw = sanitize_text(file_path.read_text(encoding="utf-8"))
    sections = re.split(r"(?m)^##\s+", raw)
    chunks: List[Dict[str, Any]] = []

    for idx, block in enumerate(sections):
        block = block.strip()
        if not block:
            continue
        lines = block.splitlines()
        if idx == 0 and lines[0].startswith("#"):
            title = lines[0].lstrip("#").strip()
            body = block
        else:
            title = lines[0].strip()
            body = f"## {block}"

        section_key = f"PRD#{title[:100]}"
        module_guess = _guess_module(title)
        chunks.append(
            {
                "service_code": service_code,
                "module_name": module_guess,
                "doc_type": "PRD",
                "section_key": section_key,
                "content_text": body,
                "metadata_json": json.dumps(
                    {"source_file": file_path.name, "section_title": title},
                    ensure_ascii=False,
                ),
                "content_hash": _sha256(body),
            }
        )
    return chunks


def _guess_module(title: str) -> str:
    t = title.lower()
    for kw in [
        "denom",
        "order",
        "stock",
        "pool",
        "distribution",
        "outbox",
        "handover",
        "otp",
        "fee",
        "branch",
        "auth",
    ]:
        if kw in t:
            return kw
    return "general"
