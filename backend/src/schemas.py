from typing import Literal, Optional

from pydantic import BaseModel, Field

MAX_MESSAGE_LENGTH = 2_000
MAX_HISTORY_MESSAGES = 12
MAX_HISTORY_MESSAGE_LENGTH = 2_000
MAX_PASSWORD_LENGTH = 256
MAX_TITLE_LENGTH = 120
MAX_DOCUMENT_LENGTH = 20_000
MAX_SESSION_MESSAGES = 50
MAX_SESSION_MESSAGE_LENGTH = 20_000


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_HISTORY_MESSAGE_LENGTH)
    source: Optional[str] = Field(default=None, max_length=256)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)
    user_name: Optional[str] = Field(default=None, max_length=128)
    # Diabaikan oleh endpoint chat; identitas selalu diambil dari token.
    employee_id: Optional[str] = Field(default=None, max_length=64)
    requester_role: Optional[str] = Field(default=None, max_length=32)
    recent_messages: list[ChatMessage] = Field(
        default_factory=list,
        max_length=MAX_HISTORY_MESSAGES,
    )


class AgentStep(BaseModel):
    thought: str
    action: str
    observation: Optional[str] = None


class DocumentCitation(BaseModel):
    source: str = Field(min_length=1, max_length=256)
    page: Optional[int] = None
    excerpt: str = Field(max_length=600)


class ChatResponse(BaseModel):
    reply: str
    source: Optional[str] = None
    agent_steps: list[AgentStep] = Field(default_factory=list)
    citations: list[DocumentCitation] = Field(default_factory=list, max_length=3)


class ChatSessionMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_SESSION_MESSAGE_LENGTH)
    source: Optional[str] = Field(default=None, max_length=256)
    citations: list[DocumentCitation] = Field(default_factory=list, max_length=3)
    time: Optional[str] = Field(default=None, max_length=64)
    liked: bool = False
    flagged: bool = False


class ChatSessionCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_TITLE_LENGTH)
    messages: list[ChatSessionMessage] = Field(
        default_factory=list,
        max_length=MAX_SESSION_MESSAGES,
    )


class ChatSessionUpdateRequest(ChatSessionCreateRequest):
    pass


class ChatSessionResponse(BaseModel):
    id: str
    owner_id: str
    title: str
    messages: list[ChatSessionMessage]
    created_at: int


class DocumentCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=MAX_TITLE_LENGTH)
    content: str = Field(min_length=1, max_length=MAX_DOCUMENT_LENGTH)


class DocumentResponse(BaseModel):
    id: str
    owner_id: str
    title: str
    content: str
    created_at: int


class AuthRegisterRequest(BaseModel):
    employee_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=8, max_length=MAX_PASSWORD_LENGTH)
    display_name: Optional[str] = Field(default=None, max_length=128)


class AuthLoginRequest(BaseModel):
    employee_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class AuthUser(BaseModel):
    employee_id: str
    display_name: Optional[str] = None
    role: str = "employee"


class AuthResponse(BaseModel):
    token: str
    user: AuthUser
