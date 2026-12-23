from unittest.mock import patch

from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_greeting_returns_suggested_questions():
    with patch("api.main._log_audit"):
        res = client.post(
            "/api/v1/rag/mint/chat",
            json={"session_id": "test", "user_id": "dev", "question": "halo"},
        )
    assert res.status_code == 200
    data = res.json()
    assert data["confidence_flag"] == "GREETING"
    assert len(data["suggested_questions"]) > 0


def test_service_list():
    with patch("api.main._log_audit"):
        res = client.post(
            "/api/v1/rag/mint/chat",
            json={
                "session_id": "test",
                "user_id": "dev",
                "question": "Service apa saja yang ada di Core Emas?",
            },
        )
    assert res.status_code == 200
    data = res.json()
    assert data["confidence_flag"] == "SERVICE_LIST"
    assert "Mint" in data["options"]


def test_coming_soon_service_routing():
    with patch("api.main._log_audit"):
        res = client.post(
            "/api/v1/rag/mint/chat",
            json={
                "session_id": "test",
                "user_id": "dev",
                "question": "Jelaskan service Adapter di Core Emas",
            },
        )
    assert res.status_code == 200
    data = res.json()
    assert data["confidence_flag"] == "COMING_SOON"
    assert "Mint" in data["options"]
    assert len(data["suggested_questions"]) > 0


@patch("api.main._log_audit")
@patch("api.main._call_llm")
@patch("api.main.hybrid_search")
def test_mint_branch_controller_grounded(mock_search, mock_llm, _mock_audit):
    mock_search.return_value = [
        {
            "chunk_id": "c1",
            "doc_type": "OPENAPI",
            "section_key": "GET /api/v1/mints/branches",
            "content_text": "List branches",
            "score": 0.72,
        }
    ]
    mock_llm.return_value = "Berikut daftar endpoint BranchController..."

    question = "Endpoint apa saja yang tersedia di BranchController?"
    res = client.post(
        "/api/v1/rag/mint/chat",
        json={"session_id": "test", "user_id": "dev", "question": question},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["confidence_flag"] == "GROUNDED"
    assert data["suggested_questions"]
    assert question not in data["suggested_questions"]


@patch("api.main._log_audit")
@patch("api.main.hybrid_search")
def test_low_confidence_returns_not_found_with_suggestions(mock_search, _mock_audit):
    mock_search.return_value = []

    res = client.post(
        "/api/v1/rag/mint/chat",
        json={
            "session_id": "test",
            "user_id": "dev",
            "question": "Berapa rate limit API?",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["confidence_flag"] == "NOT_FOUND"
    assert len(data["suggested_questions"]) > 0
