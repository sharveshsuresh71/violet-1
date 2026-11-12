# Security notes

VIOLET is an MVP starter, not a security-certified product. Do not use it for sensitive customer data or public production traffic until the deployment checklist below is completed and independently reviewed.

## Hardening included in this revision

- Passwords are stored as bcrypt hashes (cost 12); plaintext passwords are never persisted.
- Sessions are signed JWTs with required issuer, audience, issued-at, expiry, and token-version claims.
- Logging out increments the user's token version, revoking existing browser and mobile bearer sessions.
- Session cookies are HttpOnly, SameSite=Lax, and must be Secure in production.
- Production startup rejects development secrets, SQLite, insecure cookies, wildcard/non-HTTPS CORS origins, and automatic schema creation.
- Interactive OpenAPI/Swagger documentation is disabled in production.
- CORS methods and request headers are explicitly allow-listed.
- Security response headers are applied by the API and frontend.
- The in-process rate limiter is synchronized and bounded to limit memory growth from high-cardinality client addresses.
- Workspace membership and role checks remain enforced server-side; never trust workspace IDs supplied by a client.

## Required before public production use

1. Use a managed PostgreSQL database with backups, TLS, least-privilege credentials, and tested restore procedures.
2. Set unique high-entropy `SECRET_KEY`, `COOKIE_SECURE=true`, `APP_ENV=production`, and exact HTTPS `CORS_ORIGINS`.
3. Keep provider keys and database URLs in backend-only secret storage. Never use `NEXT_PUBLIC_` for secrets.
4. Deploy behind HTTPS and a trusted reverse proxy. Configure proxy headers only for known proxy IPs; do not blindly trust client-supplied forwarding headers.
5. Use a shared Redis-backed rate limiter before running multiple API workers/replicas. The current limiter is process-local and is not a substitute for edge/WAF protection.
6. Add monitoring, alerting, audit-log retention, database backup checks, and an incident-response plan.
7. Run dependency vulnerability scans and review every high/critical finding before release.
8. Review privacy, retention, recording consent, and applicable legal requirements before enabling voice or customer data features.
9. Run the API and frontend test/build workflows against the exact production environment variables and deployment topology.
10. Arrange an independent security review / penetration test before handling real customer information.

## Known limitations

- JWTs are stateless except for the per-user token-version check; logging out revokes all sessions for that user, rather than only one device.
- The API rate limiter is per process. Multi-instance deployments require a shared store.
- CSP currently allows inline scripts/styles because of the Next.js bootstrap and styling approach. A nonce-based CSP needs framework-aware implementation and browser testing before enabling strict `script-src`.
- The health endpoint is a liveness check, not a full database/provider readiness check.
- External AI/TTS/STT providers receive the content sent to them. Review their terms and data-handling settings before use.
