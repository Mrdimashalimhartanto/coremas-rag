# Golden QA — Mint Service

Folder ini berisi dataset Golden QA dan request body siap pakai untuk pengujian RAG Core Emas Mint Service.

## Aturan format

- **`.json`** — JSON array yang di-pretty-print (indentasi 2 spasi) untuk dibaca manusia.
- **`.jsonl`** — JSON Lines valid: **1 objek JSON = 1 baris**, tanpa baris kosong, untuk diproses tooling/pipeline.
- Kedua format berisi data yang sama; hanya berbeda pada format penulisan.
- Encoding UTF-8, urutan field konsisten.

## Struktur folder

Setiap dataset punya foldernya sendiri, dan di dalamnya format `json` dan `jsonl` dipisah:

```
golden-qa/
├── branch_chat_request_bodies/
│   ├── json/branch_chat_request_bodies.json
│   └── jsonl/branch_chat_request_bodies.jsonl
├── branch_rag/
│   ├── json/branch_rag.json
│   └── jsonl/branch_rag.jsonl
├── handover_chat_request_bodies/
│   ├── json/handover_chat_request_bodies.json
│   └── jsonl/handover_chat_request_bodies.jsonl
├── handover_rag/
│   ├── json/handover_rag.json
│   └── jsonl/handover_rag.jsonl
└── README.md
```

Pola path: `golden-qa/<dataset>/<json|jsonl>/<dataset>.<ext>`.

## Daftar dataset

| Dataset         | Golden QA (json)                      | Golden QA (jsonl)                       | Request Body (json)                                                   | Request Body (jsonl)                                                    | Jumlah QA | Jumlah Request | Keterangan                                                                                                                                                                                                        |
| --------------- | ------------------------------------- | --------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------: | -------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Branch          | `branch_rag/json/branch_rag.json`     | `branch_rag/jsonl/branch_rag.jsonl`     | `branch_chat_request_bodies/json/branch_chat_request_bodies.json`     | `branch_chat_request_bodies/jsonl/branch_chat_request_bodies.jsonl`     |        25 |            150 | `q01`–`q25`; request body = 55 pertanyaan kanonik `q01`–`q55` (dari `docs/rag/branch-api-qa.jsonl`) + 95 variasi `v01`–`v95`                                                                                      |
| Branch Handover | `handover_rag/json/handover_rag.json` | `handover_rag/jsonl/handover_rag.jsonl` | `handover_chat_request_bodies/json/handover_chat_request_bodies.json` | `handover_chat_request_bodies/jsonl/handover_chat_request_bodies.jsonl` |       150 |            150 | Golden QA: 40 kanonik `h01`–`h40` + 110 variasi `h41`–`h150` (diturunkan dari `HandoverController.java`). Request body: 40 kanonik `h01`–`h40` + 110 variasi `hv001`–`hv110` yang berpasangan dengan `h41`–`h150` |

## Skema Golden QA

```json
{
  "id": "q01",
  "module": "branch",
  "category": "overview",
  "question": "...",
  "answer": "...",
  "endpoint": "GET /api/v1/mints/branches",
  "source": "BranchController.java",
  "should_refuse": false,
  "expected_keywords": ["/api/v1/mints/branches", "BranchController"]
}
```

- `module`: `branch` atau `handover`.
- `endpoint`: endpoint terkait, `—` untuk pertanyaan overview, atau `semua` untuk cross-cutting.
- `should_refuse`: `true` jika pertanyaan seharusnya dijawab "tidak ditemukan".
- `expected_keywords`: kata kunci yang diharapkan muncul di konteks hasil retrieval saat evaluasi.

## Skema Request Body Chat

Sesuai model `ChatRequest` pada `api/main.py` untuk `POST /api/v1/rag/mint/chat`:

```json
{
  "session_id": "sess-q01",
  "user_id": "dev-user",
  "question": "...",
  "module_filter": "branch"
}
```

- `session_id` unik per pertanyaan:
  - Branch: `sess-q01`–`sess-q55` dan `sess-v01`–`sess-v95`.
  - Handover: `sess-h01`–`sess-h40` (kanonik) dan `sess-hv001`–`sess-hv110` (variasi).
- `module_filter` mengikuti `module` pada Golden QA (`branch` / `handover`).

## Penggunaan cepat

- Evaluasi semua Golden QA (branch + handover):

  ```bash
  ./ragctl eval
  ```

- Evaluasi per dataset:

  ```bash
  ./ragctl eval branch
  ./ragctl eval handover
  ```

- Opsi tambahan:

  ```bash
  ./ragctl eval --list-datasets
  ./ragctl eval --verbose
  ./ragctl eval --top-k 5 --min-score 0.25
  ./ragctl eval --json-report /tmp/eval-report.json
  ```

- Contoh pemanggilan chat dengan satu request body:

  ```bash
  curl -X POST http://127.0.0.1:8100/api/v1/rag/mint/chat \
    -H "Content-Type: application/json" \
    -d "$(head -n 1 inputs/mint-service/golden-qa/branch_chat_request_bodies/jsonl/branch_chat_request_bodies.jsonl)"
  ```
