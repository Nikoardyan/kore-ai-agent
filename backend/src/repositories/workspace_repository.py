"""Repository untuk riwayat chat dan dokumen milik user."""

import json
import logging
import secrets
import threading
import time

from src.database.connection import get_db_connection

logger = logging.getLogger("kore.workspace_repo")

_memory_lock = threading.Lock()
_memory_chats: dict[str, dict] = {}
_memory_docs: dict[str, dict] = {}


def _new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(8)}"


class WorkspaceRepository:
    """Menyimpan dan mengambil chat session serta dokumen per pemilik."""

    def create_chat(self, owner_id: str, title: str, messages: list[dict]) -> dict:
        record = {
            "id": _new_id("chat"),
            "owner_id": owner_id,
            "title": title,
            "messages": messages,
            "created_at": int(time.time()),
        }
        try:
            with get_db_connection() as conn:
                conn.execute(
                    """
                    INSERT INTO chat_sessions
                        (id, owner_id, title, messages_json, created_at)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        record["id"],
                        owner_id,
                        title,
                        json.dumps(messages),
                        record["created_at"],
                    ),
                )
            return record
        except Exception as exc:
            logger.warning("Fallback simpan chat ke memori: %s", exc)
            with _memory_lock:
                _memory_chats[record["id"]] = record
            return record

    def list_chats_by_owner(self, owner_id: str) -> list[dict]:
        try:
            with get_db_connection() as conn:
                rows = conn.execute(
                    """
                    SELECT id, owner_id, title, messages_json, created_at
                    FROM chat_sessions
                    WHERE LOWER(owner_id) = LOWER(%s)
                    ORDER BY created_at DESC
                    """,
                    (owner_id,),
                ).fetchall()
            return [self._row_to_chat(row) for row in rows]
        except Exception as exc:
            logger.warning("Fallback baca daftar chat dari memori: %s", exc)
            with _memory_lock:
                return [
                    dict(item)
                    for item in _memory_chats.values()
                    if item["owner_id"].lower() == owner_id.lower()
                ]

    def get_chat_by_id(self, chat_id: str) -> dict | None:
        try:
            with get_db_connection() as conn:
                row = conn.execute(
                    """
                    SELECT id, owner_id, title, messages_json, created_at
                    FROM chat_sessions
                    WHERE id = %s
                    LIMIT 1
                    """,
                    (chat_id,),
                ).fetchone()
            return self._row_to_chat(row) if row else None
        except Exception as exc:
            logger.warning("Fallback baca detail chat dari memori: %s", exc)
            with _memory_lock:
                item = _memory_chats.get(chat_id)
                return dict(item) if item else None

    def update_chat_by_id(
        self,
        chat_id: str,
        owner_id: str,
        title: str,
        messages: list[dict],
    ) -> dict | None:
        try:
            with get_db_connection() as conn:
                row = conn.execute(
                    """
                    UPDATE chat_sessions
                    SET title = %s, messages_json = %s, created_at = %s
                    WHERE id = %s AND LOWER(owner_id) = LOWER(%s)
                    RETURNING id, owner_id, title, messages_json, created_at
                    """,
                    (title, json.dumps(messages), int(time.time()), chat_id, owner_id),
                ).fetchone()
            return self._row_to_chat(row) if row else None
        except Exception as exc:
            logger.warning("Fallback perbarui chat di memori: %s", exc)
            with _memory_lock:
                item = _memory_chats.get(chat_id)
                if not item or item["owner_id"].lower() != owner_id.lower():
                    return None
                item.update(title=title, messages=messages, created_at=int(time.time()))
                return dict(item)

    def delete_chat_by_id(self, chat_id: str) -> bool:
        try:
            with get_db_connection() as conn:
                cur = conn.execute(
                    "DELETE FROM chat_sessions WHERE id = %s",
                    (chat_id,),
                )
                return cur.rowcount > 0
        except Exception as exc:
            logger.warning("Fallback hapus chat dari memori: %s", exc)
            with _memory_lock:
                return _memory_chats.pop(chat_id, None) is not None

    def create_document(self, owner_id: str, title: str, content: str) -> dict:
        record = {
            "id": _new_id("doc"),
            "owner_id": owner_id,
            "title": title,
            "content": content,
            "created_at": int(time.time()),
        }
        try:
            with get_db_connection() as conn:
                conn.execute(
                    """
                    INSERT INTO user_documents
                        (id, owner_id, title, content, created_at)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        record["id"],
                        owner_id,
                        title,
                        content,
                        record["created_at"],
                    ),
                )
            return record
        except Exception as exc:
            logger.warning("Fallback simpan dokumen ke memori: %s", exc)
            with _memory_lock:
                _memory_docs[record["id"]] = record
            return record

    def list_documents_by_owner(self, owner_id: str) -> list[dict]:
        try:
            with get_db_connection() as conn:
                rows = conn.execute(
                    """
                    SELECT id, owner_id, title, content, created_at
                    FROM user_documents
                    WHERE LOWER(owner_id) = LOWER(%s)
                    ORDER BY created_at DESC
                    """,
                    (owner_id,),
                ).fetchall()
            return [dict(row) for row in rows]
        except Exception as exc:
            logger.warning("Fallback baca daftar dokumen dari memori: %s", exc)
            with _memory_lock:
                return [
                    dict(item)
                    for item in _memory_docs.values()
                    if item["owner_id"].lower() == owner_id.lower()
                ]

    def get_document_by_id(self, doc_id: str) -> dict | None:
        try:
            with get_db_connection() as conn:
                row = conn.execute(
                    """
                    SELECT id, owner_id, title, content, created_at
                    FROM user_documents
                    WHERE id = %s
                    LIMIT 1
                    """,
                    (doc_id,),
                ).fetchone()
            return dict(row) if row else None
        except Exception as exc:
            logger.warning("Fallback baca detail dokumen dari memori: %s", exc)
            with _memory_lock:
                item = _memory_docs.get(doc_id)
                return dict(item) if item else None

    def delete_document_by_id(self, doc_id: str) -> bool:
        try:
            with get_db_connection() as conn:
                cur = conn.execute(
                    "DELETE FROM user_documents WHERE id = %s",
                    (doc_id,),
                )
                return cur.rowcount > 0
        except Exception as exc:
            logger.warning("Fallback hapus dokumen dari memori: %s", exc)
            with _memory_lock:
                return _memory_docs.pop(doc_id, None) is not None

    @staticmethod
    def _row_to_chat(row: dict) -> dict:
        raw_messages = row.get("messages_json") or "[]"
        return {
            "id": row["id"],
            "owner_id": row["owner_id"],
            "title": row["title"],
            "messages": json.loads(raw_messages),
            "created_at": row["created_at"],
        }
