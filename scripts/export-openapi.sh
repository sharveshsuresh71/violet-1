#!/usr/bin/env bash
cd "$(dirname "$0")/../services/api" && APP_ENV=test python -c "import json;from app.main import app;print(json.dumps(app.openapi(),indent=2))" > ../../packages/contracts/openapi.json
