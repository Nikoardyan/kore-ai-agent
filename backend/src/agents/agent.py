"""
agent.py - Core AI Agent runtime for KORE AI.
Menyediakan interface untuk menjalankan agent workflow (RAG, Database tools, Chat).
"""

from typing import Any, Dict, List, Optional

from src.schemas import ChatMessage, ChatRequest


class KoreAgent:
    """Agentic workspace runner untuk tools, retrieval, dan reasoning."""

    def __init__(
        self,
        employee_id: Optional[str] = None,
        user_name: Optional[str] = None,
        role: str = "employee",
    ):
        self.employee_id = employee_id
        self.user_name = user_name
        self.role = role

    def ask(
        self,
        query: str,
        history: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        """Menjalankan query melalui agent pipeline."""
        from api import run_agent_executor

        recent_messages = []
        if history:
            for h in history:
                role = "assistant" if h.get("role") in ["assistant", "ai"] else "user"
                recent_messages.append(
                    ChatMessage(
                        role=role,
                        content=h.get("content", ""),
                        source=h.get("source"),
                    )
                )

        req = ChatRequest(
            message=query,
            user_name=self.user_name,
            employee_id=self.employee_id,
            requester_role=self.role,
            recent_messages=recent_messages,
        )
        return run_agent_executor(query, req)


def run_agent(
    query: str,
    employee_id: Optional[str] = None,
    user_name: Optional[str] = None,
) -> str:
    """Helper function sederhana untuk menjalankan agent secara langsung."""
    agent = KoreAgent(employee_id=employee_id, user_name=user_name)
    result = agent.ask(query)
    return result.get("reply", "")
