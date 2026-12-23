import hmac
import json
import os
import re
from typing import Any, Dict, List, Optional

import httpx  # pyright: ignore[reportMissingImports]
import pyodbc  # pyright: ignore[reportMissingImports]
from fastapi import (
    Depends,
    FastAPI,
    HTTPException,
)  # pyright: ignore[reportMissingImports]
from fastapi.middleware.cors import (
    CORSMiddleware,
)  # pyright: ignore[reportMissingImports]
from fastapi.security import (
    HTTPAuthorizationCredentials,
    HTTPBearer,
)  # pyright: ignore[reportMissingImports]
from pydantic import BaseModel, Field  # pyright: ignore[reportMissingImports]

from api.prompts import (
    FEW_SHOT_MESSAGES,
    NOT_FOUND_ANSWER,
    SYSTEM_PROMPT,
    is_error_related_question,
)
from api.retriever import hybrid_search
from pipelines.config import settings
from pipelines.sqlserver_indexer import run_full_ingest

app = FastAPI(title="Core Emas Mint RAG Chatbot", version="1.0.0")

# ------------------------------------------------------------------------------
# 1. CORS Allowlist Eksplisit (baca RAG_CORS_ORIGINS dari .env)
# ------------------------------------------------------------------------------
_raw_origins = os.getenv(
    "RAG_CORS_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
)
_cors_origins = [
    origin.strip().rstrip("/")
    for origin in _raw_origins.split(",")
    if origin.strip() and origin.strip() != "*"
] or ["http://localhost:3000", "http://localhost:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Request-ID"],
)


# ------------------------------------------------------------------------------
# 2. Auth Dependency (baca RAG_CLIENT_TOKEN dari .env)
# ------------------------------------------------------------------------------
security = HTTPBearer(auto_error=False)


def verify_widget_token(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> None:
    expected_token = os.getenv("RAG_CLIENT_TOKEN", "").strip()
    if not expected_token:
        return

    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Missing or invalid Authorization header. Expected Bearer token.",
        )

    provided_token = credentials.credentials.strip()
    if not hmac.compare_digest(provided_token, expected_token):
        raise HTTPException(status_code=401, detail="Invalid widget API token.")


# ------------------------------------------------------------------------------
# Constants (Greetings & Multi-Service Registry)
# ------------------------------------------------------------------------------
GREETINGS = {
    "halo",
    "hallo",
    "hai",
    "hi",
    "hello",
    "hey",
    "selamat pagi",
    "selamat siang",
    "selamat sore",
    "selamat malam",
    "pagi",
    "siang",
    "sore",
    "malam",
    "thanks",
    "thank you",
    "terima kasih",
    "makasih",
}

GREETING_PREFIXES = ("halo ", "hallo ", "hai ", "hi ", "hello ", "hey ")

CORE_EMAS_SERVICES = [
    "Adapter",
    "Asset Wholesale",
    "Auth",
    "Document",
    "Installment",
    "Mail",
    "Mint",
    "Parameter",
    "Payment",
    "Pawn",
    "Stock",
    "Direct-Sales",
]

# Service yang dokumentasi PRD/Swagger-nya sudah di-ingest ke SQL Server
MINT_SERVICE_ALIASES = {"mint", "mint-service"}
ACTIVE_SERVICES = {"mint", "mint-service"}

# Kata kunci domain Mint agar pertanyaan lanjutan tanpa kata "mint" tetap ke Mint
MINT_DOMAIN_KEYWORDS = (
    "mint",
    "branch",
    "handover",
    "bast",
    "otp",
    "/api/v1/mints",
    "branchcontroller",
    "handovercontroller",
)

# Service bernama umum yang sering muncul dalam konteks teknis API Mint
AMBIGUOUS_SERVICE_NAMES = {
    "auth",
    "document",
    "mail",
    "parameter",
    "payment",
    "stock",
}

# Mapping normalisasi nama service -> kode service internal
SERVICE_CODE_MAP = {s.lower(): s.lower().replace(" ", "-") for s in CORE_EMAS_SERVICES}

SERVICE_LIST_KEYWORDS = (
    "service apa saja",
    "service api core emas",
    "daftar service",
    "list service",
    "service yang ada di core emas",
    "service core emas",
)


# ------------------------------------------------------------------------------
# Schemas
# ------------------------------------------------------------------------------
class ChatRequest(BaseModel):
    session_id: str = Field(..., min_length=1, max_length=128, examples=["sess-001"])
    user_id: str = Field(default="dev-user", min_length=1, max_length=128)
    question: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        examples=["Jelaskan endpoint POST /api/v1/mint/orders dan autentikasinya"],
    )
    module_filter: Optional[str] = None
    service_code: Optional[str] = None  # Opsional untuk multi-service routing


class Citation(BaseModel):
    chunk_id: str
    doc_type: str
    section_key: str
    score: float


class ChatResponse(BaseModel):
    answer: str
    confidence_flag: str
    citations: List[Citation]
    options: Optional[List[str]] = None
    suggested_questions: Optional[List[str]] = None


# ------------------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------------------
def _service_name_pattern(name: str) -> str:
    """Bangun pola regex fleksibel untuk spasi atau strip (mis. 'Asset Wholesale' / 'asset-wholesale')."""
    parts = [
        re.escape(part) for part in re.split(r"[\s-]+", name.lower().strip()) if part
    ]
    return r"[\s-]+".join(parts)


def _detect_service(req: ChatRequest) -> tuple[str, str]:
    """Kembalikan (service_code, display_name) berdasarkan field service_code atau teks pertanyaan."""
    # 1. Prioritaskan field service_code eksplisit dari frontend (jika dikirim)
    if req.service_code and req.service_code.strip():
        raw = req.service_code.strip().lower()
        if raw in MINT_SERVICE_ALIASES:
            return "mint", "Mint"
        for name in CORE_EMAS_SERVICES:
            code = SERVICE_CODE_MAP[name.lower()]
            if raw in (name.lower(), code):
                return code, name
        return raw, req.service_code.strip()

    q_lower = req.question.strip().lower()
    q_clean = q_lower.rstrip("!?.,")
    has_mint_context = any(kw in q_lower for kw in MINT_DOMAIN_KEYWORDS)

    # Urutkan nama terpanjang lebih dulu agar nama majemuk (mis. "Asset Wholesale") dicek duluan
    ordered_services = sorted(CORE_EMAS_SERVICES, key=len, reverse=True)

    # 2. Deteksi penyebutan eksplisit service (mis. "service Adapter", "Adapter di Core Emas", "api payment")
    for name in ordered_services:
        n_lower = name.lower()
        code = SERVICE_CODE_MAP[n_lower]
        pat = _service_name_pattern(name)

        strong_patterns = (
            rf"^{pat}$",
            rf"\b(?:service|layanan|api)\s+(?:service\s+|layanan\s+|api\s+)?{pat}\b",
            rf"\b{pat}\s+(?:service|api|di core emas)\b",
        )
        matched = any(re.search(p, q_clean) for p in strong_patterns)

        # Pola kata kerja umum ("jelaskan", "tentang", "apa itu") hanya dipakai untuk
        # nama service unik, atau jika tidak ada konteks domain Mint di pertanyaan.
        if not matched and (
            n_lower not in AMBIGUOUS_SERVICE_NAMES or not has_mint_context
        ):
            weak_pattern = rf"\b(?:tentang|jelaskan|apa itu)\s+{pat}\b"
            matched = bool(re.search(weak_pattern, q_clean))

        if matched:
            if code in MINT_SERVICE_ALIASES:
                return "mint", "Mint"
            return code, name

    # 3. Jika mengandung istilah domain Mint (branch, handover, otp, bast, dll.), arahkan ke Mint
    if has_mint_context:
        return "mint", "Mint"

    # 4. Tangkap penyebutan kata utuh untuk service non-Mint yang namanya tidak ambigu
    for name in ordered_services:
        n_lower = name.lower()
        code = SERVICE_CODE_MAP[n_lower]
        if n_lower in AMBIGUOUS_SERVICE_NAMES or code in MINT_SERVICE_ALIASES:
            continue
        pat = _service_name_pattern(name)
        if re.search(rf"\b{pat}\b", q_clean):
            return code, name

    # 5. Fallback ke service default di config (normalisasi "mint-service" -> "mint")
    default_code = settings.service_code.strip().lower()
    if default_code in MINT_SERVICE_ALIASES:
        return "mint", "Mint"
    return default_code, settings.service_code.strip().title()


def _build_suggested_questions(
    service_code: str,
    confidence_flag: str,
    question: str,
) -> List[str]:
    """Buat daftar pertanyaan lanjutan dinamis agar user tidak perlu menebak."""
    q_lower = question.strip().lower()
    q_norm = q_lower.rstrip("!?.,")
    is_mint = "mint" in (service_code or "").lower()

    suggestions: List[str] = []

    if is_mint and confidence_flag in ("GROUNDED", "PARTIAL", "NOT_FOUND"):
        if "handover" in q_lower:
            suggestions = [
                "Bagaimana cara generate OTP untuk handover?",
                "Apa saja validasi & error code di endpoint handover?",
                "Endpoint apa saja yang tersedia di BranchController?",
            ]
        elif "branch" in q_lower or "distribu" in q_lower:
            suggestions = [
                "Bagaimana cara membuat branch draft?",
                "Jelaskan endpoint GET /api/v1/mints/branches/{branchId}/handovers",
                "Bagaimana cara generate OTP untuk handover?",
            ]
        else:
            suggestions = [
                "Endpoint apa saja yang tersedia di BranchController?",
                "Bagaimana cara membuat branch draft?",
                "Bagaimana cara generate OTP untuk handover?",
                "Apa saja kode error umum di Mint Service?",
            ]
    elif confidence_flag == "COMING_SOON":
        suggestions = [
            "Apa saja endpoint di Mint Service?",
            "Service apa saja yang ada di Core Emas?",
        ]
    elif confidence_flag == "GREETING":
        suggestions = [
            "Endpoint apa saja yang tersedia di BranchController?",
            "Bagaimana cara membuat branch draft?",
            "Service apa saja yang ada di Core Emas?",
        ]

    # Hindari menyarankan kembali pertanyaan yang baru saja diajukan user
    return [
        item for item in suggestions if item.strip().lower().rstrip("!?.,") != q_norm
    ]


def _build_model_list() -> List[str]:
    """Bangun daftar prioritas model OpenRouter (utama + fallback opsional dari .env)."""
    raw_fallbacks = os.getenv("LLM_FALLBACK_MODELS", "").strip()
    if not raw_fallbacks:
        return [settings.llm_model]

    fallbacks = [m.strip() for m in raw_fallbacks.split(",") if m.strip()]
    seen = set()
    ordered = []
    for m in [settings.llm_model, *fallbacks]:
        if m and m not in seen:
            seen.add(m)
            ordered.append(m)
    return ordered


def _pack_context(chunks: List[Dict[str, Any]]) -> str:
    openapi_blocks = [
        f"[{c['doc_type']} | {c['section_key']}]\n{c['content_text']}"
        for c in chunks
        if c["doc_type"] == "OPENAPI"
    ]
    prd_blocks = [
        f"[{c['doc_type']} | {c['section_key']}]\n{c['content_text']}"
        for c in chunks
        if c["doc_type"] != "OPENAPI"
    ]

    parts = []
    if openapi_blocks:
        parts.append("=== SWAGGER_SPEC ===\n" + "\n\n".join(openapi_blocks))
    if prd_blocks:
        parts.append("=== PRD_RULES ===\n" + "\n\n".join(prd_blocks))
    return "\n\n".join(parts)


def _call_llm(context: str, question: str) -> str:
    model_list = _build_model_list()
    payload = {
        "models": model_list,  # OpenRouter otomatis fallback jika model utama kena 429/error
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            *FEW_SHOT_MESSAGES,
            {
                "role": "user",
                "content": f"Konteks:\n{context}\n\nPertanyaan:\n{question}",
            },
        ],
        "temperature": 0.1,
        "stream": False,
    }

    url = f"{settings.llm_base_url.rstrip('/')}/chat/completions"

    try:
        with httpx.Client(timeout=60.0) as client:
            resp = client.post(
                url,
                headers={
                    "Authorization": f"Bearer {settings.llm_api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        raw_detail = exc.response.text.strip()[:300]

        if status == 401:
            message = "API key LLM tidak valid atau sudah expired."
        elif status == 402:
            message = "Kuota/kredit provider LLM habis (Payment Required)."
        elif status == 403:
            message = (
                "Akses ditolak oleh provider LLM (cek izin token/preset Inference)."
            )
        elif status == 404:
            message = (
                f"Model '{', '.join(model_list)}' atau endpoint LLM tidak ditemukan."
            )
        elif status == 429:
            message = "Rate limit provider LLM tercapai, coba beberapa saat lagi."
        else:
            message = f"Provider LLM mengembalikan error HTTP {status}."

        raise HTTPException(
            status_code=502 if status >= 500 else status,
            detail={
                "error": "LLM_PROVIDER_ERROR",
                "provider_status": status,
                "models": model_list,
                "message": message,
                "provider_detail": raw_detail,
            },
        ) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail={
                "error": "LLM_TIMEOUT",
                "models": model_list,
                "message": "Koneksi ke provider LLM timeout (lebih dari 60 detik).",
            },
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail={
                "error": "LLM_CONNECTION_ERROR",
                "models": model_list,
                "message": f"Gagal terhubung ke {settings.llm_base_url}: {str(exc)}",
            },
        ) from exc

    raw = resp.text.strip()
    if not raw:
        raise HTTPException(
            status_code=502,
            detail={
                "error": "LLM_EMPTY_RESPONSE",
                "models": model_list,
                "message": f"Provider mengembalikan body kosong (status={resp.status_code}). Cek model ID '{', '.join(model_list)}'.",
            },
        )

    if raw.startswith("data:"):
        chunks = []
        for line in raw.splitlines():
            line = line.strip()
            if not line.startswith("data:") or line == "data: [DONE]":
                continue
            data = json.loads(line[5:].strip())
            delta = data["choices"][0].get("delta", {})
            if delta.get("content"):
                chunks.append(delta["content"])
        return "".join(chunks)

    return resp.json()["choices"][0]["message"]["content"]


def _log_audit(
    session_id: str,
    user_id: str,
    question: str,
    answer: str,
    confidence_flag: str,
    citations: List[Citation],
    service_code: Optional[str] = None,
) -> None:
    conn = None
    try:
        conn = pyodbc.connect(settings.sqlserver_conn_str)
        cur = conn.cursor()
        cur.execute(
            """INSERT INTO rag.chat_audit_logs
               (session_id, user_id, service_code, confidence_flag, question_text, answer_text, cited_chunks)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                session_id,
                user_id,
                service_code or settings.service_code,
                confidence_flag,
                question,
                answer,
                json.dumps([c.model_dump() for c in citations], ensure_ascii=False),
            ),
        )
        conn.commit()
    except Exception as exc:
        print(f"[WARN] Gagal menulis audit log: {exc}")
    finally:
        if conn is not None:
            conn.close()


# ------------------------------------------------------------------------------
# Endpoints
# ------------------------------------------------------------------------------
@app.get("/health")
def health():
    return {"status": "ok", "service": settings.service_code}


@app.post(
    "/api/v1/rag/mint/ingest",
    dependencies=[Depends(verify_widget_token)],
)
def trigger_ingest():
    run_full_ingest()
    return {"status": "indexed", "service": settings.service_code}


@app.post(
    "/api/v1/rag/mint/chat",
    response_model=ChatResponse,
    dependencies=[Depends(verify_widget_token)],
)
def chat(req: ChatRequest):
    normalized = req.question.strip().lower().rstrip("!?.,")

    # 1. Handle sapaan ringan tanpa membuang token LLM / memicu NOT_FOUND
    if normalized in GREETINGS or normalized.startswith(GREETING_PREFIXES):
        answer = (
            "Halo! Ada yang bisa dibantu seputar API, Java Controller, "
            "atau aturan bisnis Core Emas Mint Service?"
        )
        suggested = _build_suggested_questions("mint", "GREETING", req.question)
        _log_audit(req.session_id, req.user_id, req.question, answer, "GREETING", [])
        return ChatResponse(
            answer=answer,
            confidence_flag="GREETING",
            citations=[],
            suggested_questions=suggested,
        )

    # 2. Handle pertanyaan daftar service Core Emas tanpa memanggil LLM
    if any(kw in normalized for kw in SERVICE_LIST_KEYWORDS):
        answer = (
            "Berikut daftar service API yang dimiliki Core Emas. "
            "Pilih salah satu service di bawah untuk melihat detailnya:"
        )
        _log_audit(
            req.session_id, req.user_id, req.question, answer, "SERVICE_LIST", []
        )
        return ChatResponse(
            answer=answer,
            confidence_flag="SERVICE_LIST",
            citations=[],
            options=CORE_EMAS_SERVICES,
        )

    # 3. Multi-service routing: balas ramah jika dokumentasi service belum tersedia
    service_code, service_name = _detect_service(req)
    if service_code not in ACTIVE_SERVICES:
        answer = (
            f"Halo! Saat ini dokumentasi untuk service **{service_name}** belum tersedia "
            "karena masih dalam tahap integrasi. 😊\n\n"
            "Untuk sementara, kamu bisa menanyakan seputar **API, controller, atau aturan bisnis Mint Service**."
        )
        suggested = _build_suggested_questions(
            service_code, "COMING_SOON", req.question
        )
        _log_audit(
            req.session_id,
            req.user_id,
            req.question,
            answer,
            "COMING_SOON",
            [],
            service_code=service_code,
        )
        return ChatResponse(
            answer=answer,
            confidence_flag="COMING_SOON",
            citations=[],
            options=["Mint"],
            suggested_questions=suggested,
        )

    # 4. Normalisasi string kosong menjadi None agar SQL filter tidak membaca ""
    module_filter = req.module_filter.strip() if req.module_filter else None
    if module_filter == "":
        module_filter = None

    chunks = hybrid_search(
        req.question,
        service_code=settings.service_code,
        module_name=module_filter,
        top_k=settings.top_k_hybrid,
    )
    citations = [
        Citation(
            chunk_id=c["chunk_id"],
            doc_type=c["doc_type"],
            section_key=c["section_key"],
            score=c["score"],
        )
        for c in chunks
    ]

    top_score = chunks[0]["score"] if chunks else 0.0
    low_confidence = not chunks or top_score < settings.min_confidence_score

    if low_confidence and not (chunks and is_error_related_question(req.question)):
        suggested = _build_suggested_questions(
            service_code=service_code,
            confidence_flag="NOT_FOUND",
            question=req.question,
        )
        _log_audit(
            req.session_id,
            req.user_id,
            req.question,
            NOT_FOUND_ANSWER,
            "NOT_FOUND",
            citations,
            service_code=settings.service_code,
        )
        return ChatResponse(
            answer=NOT_FOUND_ANSWER,
            confidence_flag="NOT_FOUND",
            citations=citations,
            suggested_questions=suggested,
        )

    context = _pack_context(chunks)
    answer = _call_llm(context, req.question)
    if NOT_FOUND_ANSWER in answer:
        confidence_flag = "NOT_FOUND"
    else:
        confidence_flag = "GROUNDED" if top_score >= 0.4 else "PARTIAL"

    suggested = _build_suggested_questions(
        service_code=service_code,
        confidence_flag=confidence_flag,
        question=req.question,
    )

    _log_audit(
        req.session_id,
        req.user_id,
        req.question,
        answer,
        confidence_flag,
        citations,
        service_code=settings.service_code,
    )
    return ChatResponse(
        answer=answer,
        confidence_flag=confidence_flag,
        citations=citations,
        suggested_questions=suggested,
    )
