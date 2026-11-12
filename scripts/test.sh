#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
(cd services/api && python -m pytest -q)
(cd apps/web && npm run typecheck && npm test && npm run build)
