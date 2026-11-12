# VIOLET 0.2.0 — security and reliability refresh

## Included
- Added per-user session versioning and a database migration (`0002`) so logout invalidates previously issued browser and mobile tokens.
- Strengthened JWT validation with required issuer, audience, issued-at, expiry, and token-version claims.
- Kept bcrypt password hashing and made its cost explicit at 12.
- Bounded and synchronized the in-process rate limiter to prevent unbounded client-key growth.
- Added request throttling to AI conversation sends and workspace creation.
- Tightened production configuration checks: strong secret, PostgreSQL, HTTPS-only exact CORS origins, secure cookies, and Alembic-managed schema changes.
- Disabled Swagger, ReDoc, and OpenAPI endpoints in production.
- Restricted CORS methods and headers; added defensive API response headers.
- Rejected blank display names, workspace names, conversation titles, and messages.
- Added production security guidance, a root Docker ignore file, safer ignore patterns, and Dependabot update configuration.
- Updated CI to Node.js 22 and aligned the frontend package version and lockfile at 0.2.0.

## Checks performed in the build environment
- Python source syntax compilation: passed.
- `next.config.js` Node syntax check: passed.
- JSON manifest parsing: passed.
- `package.json` / `package-lock.json` dependency metadata match: passed.
- Alembic SQLite upgrade, downgrade to `0001`, and re-upgrade to `0002`: passed; `users.token_version` exists.

## Checks blocked by this environment
- Full API pytest suite could not start because the environment does not have the declared `bcrypt` dependency installed, and package installation could not reach the package index.
- Frontend `npm ci`, typecheck, tests, and production build could not complete because package registry DNS/network access was unavailable.
- Docker/Compose, PostgreSQL, real provider integrations, and deployed-browser checks were not available here.

Run `scripts/test.sh` from the repository root in a network-enabled development environment before deployment. Treat this as a hardened MVP refresh, not a security certification. Complete the checklist in `SECURITY.md` before storing real customer data.
