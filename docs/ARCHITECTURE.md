# Architecture
- `services/api/app/routers/*`: HTTP layer. `deps.py`: auth + `workspace_ctx` (header `X-Workspace-Id` verified against memberships; non-members get 404). Every query filters by `workspace_id`.
- `providers/`: `llm.py` (Groq primary; legacy OpenAI adapter; demo mode), `tts.py` (Fish Audio REST), `stt.py` (OpenAI), `telephony.py` (contract only). Routers receive providers via FastAPI dependencies so tests inject mocks.
- `orchestrator.py`: builds the system prompt from ONLY the active workspace (personal -> memory, business -> knowledge).
- Fallback policy: none. Provider failure returns an error; the user message is kept; no fake reply is written.
- Roles: viewer=read, staff=read+write, admin/owner=manage (knowledge, approvals decisions, audit, settings).
- Data model: 15 tables, UUID PKs, FKs with indexes (see `app/models.py`, migration `0001`).
