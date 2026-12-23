import hashlib
import json
from pathlib import Path
from typing import List, Dict, Any, Optional
import httpx
import pyodbc

from pipelines.config import settings
from pipelines.ingest_prd import parse_prd_markdown
from pipelines.ingest_openapi import parse_openapi_to_api_cards


def get_embedding(text: str) -> Optional[List[float]]:
    if not settings.embedding_base_url or not settings.embedding_model:
        return None
    url = f"{settings.embedding_base_url.rstrip('/')}/embeddings"
    with httpx.Client(timeout=30.0) as client:
        resp = client.post(url, json={"model": settings.embedding_model, "input": text})
        resp.raise_for_status()
        data = resp.json()
        return data["data"][0]["embedding"]


def upsert_document_and_chunks(
    conn,
    service_code: str,
    doc_type: str,
    title: str,
    source_path: str,
    chunks: List[Dict[str, Any]],
    version_tag: str = "v1.0",
):
    doc_hash = hashlib.sha256(
        "".join(c["content_hash"] for c in chunks).encode("utf-8")
    ).hexdigest()
    cur = conn.cursor()

    cur.execute(
        """SELECT document_id, content_hash FROM rag.kb_documents
           WHERE service_code = ? AND doc_type = ? AND source_path = ?""",
        (service_code, doc_type, source_path),
    )
    row = cur.fetchone()
    if row and row[1].strip() == doc_hash:
        print(f"[SKIP] {source_path} tidak berubah (hash sama).")
        return

    if row:
        document_id = row[0]
        cur.execute(
            """UPDATE rag.kb_documents
               SET title = ?, version_tag = ?, content_hash = ?, updated_at = SYSUTCDATETIME()
               WHERE document_id = ?""",
            (title, version_tag, doc_hash, document_id),
        )
        cur.execute("DELETE FROM rag.kb_chunks WHERE document_id = ?", (document_id,))
    else:
        cur.execute(
            """INSERT INTO rag.kb_documents (service_code, doc_type, title, source_path, version_tag, content_hash)
               OUTPUT INSERTED.document_id
               VALUES (?, ?, ?, ?, ?, ?)""",
            (service_code, doc_type, title, source_path, version_tag, doc_hash),
        )
        document_id = cur.fetchone()[0]

    for ch in chunks:
        emb = get_embedding(ch["content_text"])
        emb_json = json.dumps(emb) if emb else None
        cur.execute(
            """INSERT INTO rag.kb_chunks
               (document_id, service_code, module_name, doc_type, section_key, content_text, metadata_json, embedding_json, content_hash)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                document_id,
                ch["service_code"],
                ch["module_name"],
                ch["doc_type"],
                ch["section_key"],
                ch["content_text"],
                ch["metadata_json"],
                emb_json,
                ch["content_hash"],
            ),
        )
    conn.commit()
    print(f"[INDEXED] {source_path} -> {len(chunks)} chunks.")


def run_full_ingest(base_input_dir: Path = Path("inputs/mint-service")):
    conn = pyodbc.connect(settings.sqlserver_conn_str)
    try:
        prd_dir = base_input_dir / "prd"
        for f in sorted(prd_dir.glob("*.md")):
            chunks = parse_prd_markdown(f, settings.service_code)
            upsert_document_and_chunks(
                conn, settings.service_code, "PRD", f.stem, str(f), chunks
            )

        openapi_dir = base_input_dir / "openapi"
        for f in sorted(
            list(openapi_dir.glob("*.json"))
            + list(openapi_dir.glob("*.yaml"))
            + list(openapi_dir.glob("*.yml"))
        ):
            chunks = parse_openapi_to_api_cards(f, settings.service_code)
            upsert_document_and_chunks(
                conn, settings.service_code, "OPENAPI", f.stem, str(f), chunks
            )
    finally:
        conn.close()


if __name__ == "__main__":
    run_full_ingest()
