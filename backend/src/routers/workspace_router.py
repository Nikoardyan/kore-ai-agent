"""Router tipis untuk endpoint riwayat chat dan dokumen personal."""

from fastapi import APIRouter, Depends, Header

from src.schemas import (
    ChatSessionCreateRequest,
    ChatSessionResponse,
    ChatSessionUpdateRequest,
    DocumentCreateRequest,
    DocumentResponse,
)
from src.services.workspace_service import WorkspaceService

router = APIRouter(tags=["workspace"])
_service = WorkspaceService()


def _require_user(authorization: str | None = Header(default=None)) -> dict:
    import api

    token = api._read_bearer_token(authorization)
    return api._get_user_from_token(token)


@router.post("/chats", response_model=ChatSessionResponse)
def create_chat_session(
    payload: ChatSessionCreateRequest,
    user: dict = Depends(_require_user),
):
    msgs = [m.model_dump() for m in payload.messages]
    return _service.create_chat(user["employee_id"], payload.title, msgs)


@router.get("/chats", response_model=list[ChatSessionResponse])
def list_chat_sessions(user: dict = Depends(_require_user)):
    return _service.list_chats(user["employee_id"])


@router.get("/chats/{chat_id}", response_model=ChatSessionResponse)
def get_chat_session(chat_id: str, user: dict = Depends(_require_user)):
    return _service.get_chat(chat_id, user["employee_id"])


@router.put("/chats/{chat_id}", response_model=ChatSessionResponse)
def update_chat_session(
    chat_id: str,
    payload: ChatSessionUpdateRequest,
    user: dict = Depends(_require_user),
):
    messages = [message.model_dump() for message in payload.messages]
    return _service.update_chat(
        chat_id,
        user["employee_id"],
        payload.title,
        messages,
    )


@router.delete("/chats/{chat_id}")
def delete_chat_session(chat_id: str, user: dict = Depends(_require_user)):
    return _service.delete_chat(chat_id, user["employee_id"])


@router.post("/documents", response_model=DocumentResponse)
def create_document(
    payload: DocumentCreateRequest,
    user: dict = Depends(_require_user),
):
    return _service.create_document(
        user["employee_id"],
        payload.title,
        payload.content,
    )


@router.get("/documents", response_model=list[DocumentResponse])
def list_documents(user: dict = Depends(_require_user)):
    return _service.list_documents(user["employee_id"])


@router.get("/documents/{doc_id}", response_model=DocumentResponse)
def get_document(doc_id: str, user: dict = Depends(_require_user)):
    return _service.get_document(doc_id, user["employee_id"])


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: str, user: dict = Depends(_require_user)):
    return _service.delete_document(doc_id, user["employee_id"])
