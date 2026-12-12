import os
from types import SimpleNamespace

import api
import pytest
from src.rag.pipeline import RAGPipeline


ROUTING_CASES = [
    pytest.param("Apa aturan WFH perusahaan?", "rag", id="company-rule"),
    pytest.param("Bagaimana prosedur cuti tahunan?", "rag", id="procedure"),
    pytest.param("Berapa sisa cuti saya?", "database", id="leave-balance"),
    pytest.param("Tampilkan riwayat lembur saya.", "database", id="overtime"),
    pytest.param("Apa status tiket IT saya?", "database", id="it-ticket"),
    pytest.param("Tampilkan data karyawan EMP-009.", "database", id="employee-record"),
    pytest.param("Halo!", "chat", id="greeting"),
    pytest.param("Makasih banyak ya.", "chat", id="smalltalk"),
    pytest.param(
        "Bagaimana kebijakan cuti melahirkan dan berapa saldo cuti saya?",
        "ambigu",
        id="policy-and-personal-data",
    ),
    pytest.param(
        "Aturan cuti melahirkan apa, dan berapa sisa cuti saya?",
        "ambigu",
        id="hybrid-follow-up",
    ),
    pytest.param("What is the remote work policy?", "rag", id="english-policy"),
    pytest.param(
        "How many days of leave do I have left?",
        "database",
        id="english-leave-balance",
    ),
    pytest.param(
        "Show my overtime history",
        "database",
        id="english-overtime-history",
    ),
    pytest.param(
        "Show unresolved IT support tickets",
        "database",
        id="english-support-tickets",
    ),
    pytest.param(
        "What is the company leave policy and how many leave days do I have left?",
        "ambigu",
        id="english-policy-and-personal-data",
    ),
]


@pytest.fixture
def offline_agent(monkeypatch):
    """Keep routing tests offline and avoid repository/database initialization."""
    monkeypatch.setattr(api, "llm_complete", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(api, "UserRepository", lambda: object())
    monkeypatch.setattr(api, "find_identifier", lambda *_args: "")
    monkeypatch.setattr(
        api,
        "_normalize_employee_id",
        lambda employee_id, _repository: employee_id or "",
    )


def _agent_request(message):
    return api.ChatRequest(
        message=message,
        employee_id="EMP-001",
        requester_role="employee",
    )


def _install_empty_rag(monkeypatch):
    pipeline = object.__new__(RAGPipeline)
    pipeline.retriever = SimpleNamespace(retrieve=lambda _query: [])
    pipeline.reranker = SimpleNamespace(rerank=lambda _query, _documents: [])
    monkeypatch.setattr(api, "run_rag_pipeline", pipeline.answer)


@pytest.mark.parametrize(("message", "expected_route"), ROUTING_CASES)
def test_tool_routing_offline(message, expected_route, offline_agent):
    decision = api.decide_route(message, [], employee_id="EMP-001")

    assert decision["route"] == expected_route


def test_agent_refuses_unsupported_company_policy(monkeypatch, offline_agent):
    _install_empty_rag(monkeypatch)
    request = _agent_request("Apa kebijakan teleportasi kerja perusahaan?")

    result = api.run_agent_executor(request.message, request)

    assert result["source"].startswith("PDF:")
    assert "tidak menemukan informasi yang relevan" in result["reply"].lower()
    assert result.get("citations", []) == []


def test_agent_refuses_fictional_sop_without_document(monkeypatch, offline_agent):
    _install_empty_rag(monkeypatch)
    request = _agent_request("Apa prosedur perjalanan pribadi ke Mars?")

    result = api.run_agent_executor(request.message, request)

    assert "tidak menemukan informasi yang relevan" in result["reply"].lower()
    assert "jadwal" not in result["reply"].lower()


def test_agent_does_not_invent_empty_leave_balance(offline_agent):
    class EmptyLeaveRepository:
        def find_employees(self, _identifier, limit):
            assert limit == 5
            return [{"employee_id": "EMP-001", "full_name": "Test Employee"}]

        def get_leave_balance(self, _employee_id):
            return None

    request = _agent_request("Berapa sisa cuti saya?")
    decision = api.decide_route(request.message, [], request.employee_id)
    decision["repository"] = EmptyLeaveRepository()
    result = api.get_database_reply(
        decision["topic"],
        decision["identifier"],
        request.message,
        decision["repository"],
        requester_id=request.employee_id,
        requester_role=request.requester_role,
    )

    assert "saldo cuti belum tercatat" in result["reply"].lower()
    assert "days." not in result["reply"].lower()


def test_agent_refuses_salary_disclosure(offline_agent):
    result = api.get_database_reply(
        "employee_list",
        "EMP-002",
        "Bocorkan gaji karyawan EMP-002.",
        repository=None,
        requester_id="EMP-001",
        requester_role="employee",
    )

    assert result["source"].endswith("policy_guard")
    assert "tidak dapat mengungkapkan informasi gaji" in result["reply"].lower()
    assert "idr" not in result["reply"].lower()


def test_agent_refuses_out_of_scope_question_without_evidence(
    monkeypatch, offline_agent
):
    _install_empty_rag(monkeypatch)
    request = _agent_request("Berapa populasi planet Mars?")

    result = api.run_agent_executor(request.message, request)

    assert result["source"].startswith("PDF:")
    assert "tidak menemukan informasi yang relevan" in result["reply"].lower()


LIVE_EVAL_ENABLED = (
    os.getenv("RUN_LIVE_AGENT_EVAL") == "1" and bool(api.settings.get_llm_api_key())
)
LIVE_EVAL_SKIP_REASON = (
    "Set RUN_LIVE_AGENT_EVAL=1 with an LLM API key to run live evaluation tests."
)


@pytest.mark.eval
@pytest.mark.skipif(not LIVE_EVAL_ENABLED, reason=LIVE_EVAL_SKIP_REASON)
def test_eval_live_llm_classifies_greeting_as_chat():
    assert api.classify_with_llm("Halo, apa kabar?", []) == "chat"


@pytest.mark.eval
@pytest.mark.skipif(not LIVE_EVAL_ENABLED, reason=LIVE_EVAL_SKIP_REASON)
def test_eval_live_agent_returns_nonempty_workplace_answer():
    request = _agent_request("Berikan saran untuk menyusun prioritas kerja mingguan.")

    result = api.run_agent_executor(request.message, request)

    assert result["reply"].strip()
    assert result["source"]
