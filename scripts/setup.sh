#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || cp .env.example .env
python3 -m venv .venv && . .venv/bin/activate
pip install -r services/api/requirements.txt
(cd services/api && AUTO_CREATE_TABLES=false alembic upgrade head)
(cd apps/web && npm install)
echo "Done. Run scripts/dev.sh"
