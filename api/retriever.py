import json
import math
import re
from typing import List, Dict, Any, Optional
import pyodbc

from pipelines.config import settings
from pipelines.sqlserver_indexer import get_embedding


def _cosine(a: List[float], b: List[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def _extract_path_hint(question: str) -> Optional[str]:
    m = re.search(r"(/api/[A-Za-z0-9_\-/{}]+)", question)
    return m.group(1) if m else None

_ENDPOINT_LIST_PATTERN = re.compile(
    r"(endpoint apa saja|daftar endpoint|list endpoint|semua endpoint|seluruh endpoint|"
    r"berapa (banyak )?endpoint|jumlah endpoint|total endpoint|"
    r"sebutkan .{0,40}endpoint|endpoint handler|"
    r"controller|api service|daftar api|list api|semua api|seluruh api|"
    r"api apa saja|apa saja api|berapa (banyak )?api|jumlah api|operationid|operation id)",
    re.IGNORECASE,
)


def hybrid_search(
    question: str,
    service_code: str = "mint-service",
    module_name: Optional[str] = None,
    top_k: int = 8,
) -> List[Dict[str, Any]]:
    """Hybrid Retrieval di SQL Server: Exact Path Boost + Keyword Score + Optional Vector Cosine (RRF)."""
    conn = pyodbc.connect(settings.sqlserver_conn_str)
    try:
        cur = conn.cursor()
        sql = """SELECT chunk_id, doc_type, module_name, section_key, content_text, metadata_json, embedding_json
                 FROM rag.kb_chunks
                 WHERE service_code = ?"""
        params: List[Any] = [service_code]
        if module_name:
            sql += " AND module_name = ?"
            params.append(module_name)

        cur.execute(sql, params)
        rows = cur.fetchall()
    finally:
        conn.close()

    q_lower = question.lower()
    q_tokens = set(re.findall(r"[a-z0-9_\-/]+", q_lower))
    path_hint = _extract_path_hint(question)
    asks_endpoint_list = bool(_ENDPOINT_LIST_PATTERN.search(question))
    q_emb = get_embedding(question)

    scored = []
    for row in rows:
        chunk_id, doc_type, mod, section_key, content_text, meta_json, emb_json = row
        text_lower = (section_key + " " + content_text).lower()
        overlap = sum(1 for t in q_tokens if len(t) > 2 and t in text_lower)
        kw_score = overlap / max(len(q_tokens), 1)
        exact_boost = (
            1.5 if (path_hint and path_hint.lower() in section_key.lower()) else 0.0
        )

        vec_score = 0.0
        if q_emb and emb_json:
            vec_score = _cosine(q_emb, json.loads(emb_json))

        total_score = (
            exact_boost + (0.6 * vec_score if q_emb else kw_score) + (0.4 * kw_score)
        )
        # Pertanyaan daftar/jumlah endpoint tidak boleh mengandalkan top_k API
        # Card saja (top_k=8 < 12 endpoint handover). Boost chunk API_INDEX
        # agar daftar lengkap hasil ingest selalu masuk konteks LLM.
        if asks_endpoint_list and section_key.startswith("API_INDEX "):
            total_score += 1.0
        if total_score > 0:
            scored.append(
                {
                    "chunk_id": str(chunk_id),
                    "doc_type": doc_type,
                    "module_name": mod,
                    "section_key": section_key,
                    "content_text": content_text,
                    "metadata": json.loads(meta_json) if meta_json else {},
                    "score": round(total_score, 4),
                }
            )

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]
