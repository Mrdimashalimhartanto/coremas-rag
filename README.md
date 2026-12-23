# Core Emas RAG (`coremas-rag`)

Retrieval-Augmented Generation (RAG) service and AI assistant for **Core Emas (`mint-service`)**. This project answers operational, API handover, and workflow questions accurately by combining indexed OpenAPI specifications and internal documentation with an LLM backend via OpenRouter.

---

## ✨ Features

- **Offline Indexing Pipeline** — Parses and chunks OpenAPI specifications (`ingest_openapi.py`) and project documentation into vector embeddings.
- **Grounded RAG Responses** — Retrieves relevant API/documentation context before generating responses, reducing hallucinations and filtering noisy internal tags (e.g., `openapi`, `prd`).
- **OpenRouter LLM Integration** — Flexible LLM configuration via environment variables.
- **Interactive Chat Widget Support** — Designed for suggested question picking (`onPickQuestion` / `handlePickQuestion`) with graceful fallback messaging when `mint-service` is unavailable.
- **Automated Testing** — Endpoint and behavior tests powered by `pytest` and `httpx`.

---

## 🏗️ Architecture

```text
[Offline Indexing]
OpenAPI Specs / Docs ──▶ Chunking ──▶ Embeddings ──▶ Vector Store

[Runtime Retrieval & Generation]
User Query ──▶ Similarity Search ──▶ Prompt Injection (api/prompts.py) ──▶ LLM (OpenRouter) ──▶ Grounded Response
```

---

## 📁 Project Structure

```text
coremas-rag/
├── api/
│   └── prompts.py          # System & RAG prompt templates
├── main.py                 # FastAPI backend entrypoint
├── ingest_openapi.py       # OpenAPI specification ingestion script
├── test_chat.py            # Automated tests for chat endpoints
├── .env.example            # Example environment variables (safe to commit)
├── .gitignore              # Ignores .env, .venv, caches, etc.
├── requirements.txt        # Python dependencies
└── README.md               # Project documentation
```

---

## ⚙️ Prerequisites

- **Python** 3.10+
- **Virtual Environment** (`venv`)
- **OpenRouter API Key** (or compatible LLM API key)
- **Git**

---

## 🚀 Step-by-Step Setup & Usage

### 1. Clone the Repository

```bash
git clone [https://github.com/Mrdimashalimhartanto/coremas-rag.git](https://github.com/Mrdimashalimhartanto/coremas-rag.git)
cd coremas-rag
```

### 2. Create and Activate Virtual Environment

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
pip install pytest httpx
```

### 4. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your credentials (**never commit `.env`**):

```bash
cp .env.example .env
```

Example `.env`:

```env
OPENROUTER_API_KEY=your_openrouter_api_key_here
MODEL_NAME=your_preferred_model
```

### 5. Run OpenAPI Ingestion

Index or re-index the OpenAPI specifications into the vector store:

```bash
source .venv/bin/activate
python ingest_openapi.py
```

> **Note:** Every time you modify `ingest_openapi.py` or `api/prompts.py`, re-run ingestion (if needed) and restart the server so the latest changes take effect.

### 6. Start the Service

```bash
source .venv/bin/activate
uvicorn main:app --reload --port 8000
```

Once running, verify the service in your browser:
- Root / Health: `http://localhost:8000`
- Interactive Swagger UI: `http://localhost:8000/docs`

### 7. Run Automated Tests

Execute the test suite inside the virtual environment:

```bash
source .venv/bin/activate
python -m pytest
```

---

## 🛠️ Troubleshooting

| Issue | Cause | Solution |
| --- | --- | --- |
| `externally-managed-environment` on `pip install` | Installing packages globally outside venv | Activate virtual environment first: `source .venv/bin/activate` |
| `ModuleNotFoundError: No module named 'api'` | Running `pytest` without project root in `PYTHONPATH` | Run using `python -m pytest` |
| `mint-service` unavailable on frontend | Backend server not running or wrong port/URL | Verify `uvicorn main:app --reload --port 8000` is running |
| GitHub Push Protection (`GH013`) | `.env` or API key committed to Git | Add `.env` to `.gitignore`, remove from history (`git filter-repo`), and revoke/rotate the key |

---

## 🔒 Security Guidelines

- Always keep `.env` in `.gitignore` so API keys are never pushed to GitHub.
- Commit `.env.example` with placeholder values only.
- If a secret is ever leaked in a commit:
  1. Remove `.env` from Git history (`git filter-repo --path .env --invert-paths --force`).
  2. Force-push the cleaned branch (`git push -u origin main --force`).
  3. **Immediately revoke and regenerate** the leaked key in your OpenRouter dashboard.

---

## 🧰 Tech Stack

- **Backend:** Python, FastAPI, Uvicorn
- **RAG & ML:** PyTorch, Embeddings, Vector Store
- **LLM Gateway:** OpenRouter
- **Testing:** `pytest`, `httpx`
