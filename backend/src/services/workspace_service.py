"""Service layer dengan verifikasi kepemilikan (anti-IDOR)."""

from fastapi import HTTPException

from src.repositories.workspace_repository import WorkspaceRepository


def _ensure_owner(record: dict | None, requester_id: str) -> dict:
    """Tolak akses jika resource tidak ada (404) atau bukan milik user (403)."""
    if record is None:
        raise HTTPException(status_code=404, detail="Resource tidak ditemukan.")
    owner = str(record.get("owner_id") or "").strip().lower()
    if owner != requester_id.strip().lower():
        raise HTTPException(
            status_code=403,
            detail="Akses ditolak. Anda bukan pemilik resource ini.",
        )
    return record


class WorkspaceService:
    """Logika bisnis untuk riwayat chat dan dokumen milik user."""

    def __init__(self, repository: WorkspaceRepository | None = None):
        self.repository = repository or WorkspaceRepository()

    def create_chat(self, owner_id: str, title: str, messages: list[dict]) -> dict:
        return self.repository.create_chat(owner_id, title.strip(), messages)

    def list_chats(self, owner_id: str) -> list[dict]:
        return self.repository.list_chats_by_owner(owner_id)

    def get_chat(self, chat_id: str, requester_id: str) -> dict:
        record = self.repository.get_chat_by_id(chat_id)
        return _ensure_owner(record, requester_id)

    def update_chat(
        self,
        chat_id: str,
        requester_id: str,
        title: str,
        messages: list[dict],
    ) -> dict:
        self.get_chat(chat_id, requester_id)
        record = self.repository.update_chat_by_id(
            chat_id,
            requester_id,
            title.strip(),
            messages,
        )
        return _ensure_owner(record, requester_id)

    def delete_chat(self, chat_id: str, requester_id: str) -> dict:
        record = self.repository.get_chat_by_id(chat_id)
        _ensure_owner(record, requester_id)
        self.repository.delete_chat_by_id(chat_id)
        return {"deleted": True, "id": chat_id}

    def create_document(self, owner_id: str, title: str, content: str) -> dict:
        return self.repository.create_document(owner_id, title.strip(), content)

    def list_documents(self, owner_id: str) -> list[dict]:
        return self.repository.list_documents_by_owner(owner_id)

    def get_document(self, doc_id: str, requester_id: str) -> dict:
        record = self.repository.get_document_by_id(doc_id)
        return _ensure_owner(record, requester_id)

    def delete_document(self, doc_id: str, requester_id: str) -> dict:
        record = self.repository.get_document_by_id(doc_id)
        _ensure_owner(record, requester_id)
        self.repository.delete_document_by_id(doc_id)
        return {"deleted": True, "id": doc_id}
