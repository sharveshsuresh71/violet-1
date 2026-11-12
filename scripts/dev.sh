#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."; . .venv/bin/activate
(cd services/api && uvicorn app.main:app --reload --port 8000) &
(cd apps/web && API_URL=http://localhost:8000 npm run dev) &
wait
