# Project Engineering Rules (Antigravity)

## 1. Architecture & Context Discipline
- **Strict Layering (Backend):** Keep `routers/` thin (HTTP request/response only, max 120 lines). Put business logic in `services/`, database/vector queries in `repositories/`, and validation in `schemas/`.
- **No God Files:** Never exceed 250 lines per file. Split complex RAG or agent steps into focused modules (`retriever.py`, `prompt_builder.py`, `agent_runner.py`).
- **Frontend Separation:** Keep API calls in `src/api/`, state/streaming logic in `src/hooks/`, TypeScript contracts in `src/types/`, and pure UI in `src/components/`.

## 2. Security Guardrails (Mandatory)
- Every data-access endpoint MUST verify resource ownership (`user_id`) and role (`RBAC`) to prevent IDOR. Never trust client-supplied IDs alone.
- Enforce strict Pydantic input limits (`max_length`) on all chat and upload payloads.
- Never hardcode secrets, API keys, or wildcard CORS (`*`).

## 3. UI Rules — ZERO AI SLOP
- **Style:** Minimalist, high-density enterprise UI inspired by Linear, Vercel, and Perplexity.
- **Colors:** Neutral base (`white`/`zinc-50` or `zinc-950`/`zinc-900`) with `1px` crisp hairline borders (`border-zinc-200` or `border-zinc-800`). Use ONE sharp accent color (`blue-600` or `emerald-600`) only for primary actions.
- **BANNED:** No purple/neon gradients (`bg-gradient-to-*`), no heavy shadows (`shadow-lg`, `shadow-xl`), no glassmorphism (`backdrop-blur`), no WhatsApp-style chat bubbles, and no emojis in UI labels.
- **Metadata:** Render user role badges, security status, and document citations using `font-mono text-xs`.

## 4. Verification Loop (Required Before Finishing)
- Before concluding any task, run `ruff check backend/ --select E,F,S` and `pytest` in the terminal.
- Fix all lint warnings, security flags, or failed tests until 100% green before reporting completion.
