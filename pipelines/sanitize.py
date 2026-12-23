import re

SECRET_PATTERNS = [
    re.compile(r"(Authorization\s*:\s*Basic\s+)[A-Za-z0-9+/=]{6,}", re.IGNORECASE),
    re.compile(r"(Authorization\s*:\s*Bearer\s+)[A-Za-z0-9._\-]{10,}", re.IGNORECASE),
    re.compile(r"(password[\"']?\s*[:=]\s*[\"'])[^\"']+([\"'])", re.IGNORECASE),
]


def sanitize_text(text: str) -> str:
    """Menghapus token, header Basic Auth asli, atau password literal sebelum masuk ke RAG."""
    cleaned = text
    cleaned = SECRET_PATTERNS[0].sub(r"\1<REDACTED_BASE64>", cleaned)
    cleaned = SECRET_PATTERNS[1].sub(r"\1<REDACTED_TOKEN>", cleaned)
    cleaned = SECRET_PATTERNS[2].sub(r"\1<REDACTED>\2", cleaned)
    return cleaned
