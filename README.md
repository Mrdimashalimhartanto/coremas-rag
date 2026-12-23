# Core Emas RAG (`coremas-rag`)

Retrieval-Augmented Generation (RAG) service and AI assistant for **Core Emas (`mint-service`)**, designed to answer operational, API handover, and workflow questions accurately using indexed OpenAPI specs and internal documentation.

---

## ✨ Features

- **Offline Indexing Pipeline** — Parses and chunks OpenAPI specifications (`ingest_openapi.py`) and project documentation into vector embeddings.
- **Grounded RAG Responses** — Retrieves relevant API/documentation context before generating responses, minimizing hallucinations and filtering out noisy internal tags (e.g., `openapi`, `prd`).
- **OpenRouter LLM Integration** — Configurable LLM backend via environment variables.
- **Interactive Chat Widget Support** — Supports suggested question picking (`onPickQuestion` / `handlePickQuestion`) and graceful fallback when `mint-service` is unavailable.
- **Automated Testing** — End-to-end and API contract tests using `pytest` and `httpx`.

---

## 🏗️ Architecture

1. **Offline Indexing**
   - Source documents (`OpenAPI` specs, PRDs, handover docs) → Chunking → Embeddings → Vector Store
2. **Runtime Retrieval & Generation**
   - User Query → Vector Similarity Search → Context Injection (`api/prompts.py`) → LLM (OpenRouter) → Grounded Answer

---

## 📁 Project Structure

```text
coremas-rag/
├── api/
│   └── prompts.py          # System & RAG prompt templates
├── main.py                 # FastAPI / backend service entrypoint
├── ingest_openapi.py       # OpenAPI specification ingestion script
├── test_chat.py            # Automated tests for chat endpoints
├── .env.example            # Example environment variables (safe to commit)
├── .gitignore              # Ignores .env, .venv, caches, etc.
├── requirements.txt        # Python dependencies
└── README.md
