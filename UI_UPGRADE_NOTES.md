# Violet UI upgrade (0.3.0 web)

What changed (apps/web only; the API, database and tests are untouched):
- New signed-out landing page: `app/Landing.tsx` + `app/landing.css`, a scroll story that pins your `husky-dog` GLB (`public/models/husky-dog.glb`) and renders it with three.js.
- `package.json`: added `three` and `@types/three`. **Run `npm install` and commit the updated `package-lock.json`** (the Docker build uses `npm ci` and fails if the lockfile is stale).
- `next.config.js`: CSP now allows `wasm-unsafe-eval` (meshopt decoder) and `blob:`/`data:` in `connect-src` (texture decoding).
- `Dockerfile`: now copies `public/` into the runtime image so the model is served.
- `app/page.tsx`: shows the landing page before sign-in, a branded loading screen ("created by Sharvesh from Sharkwebs"), and a "Back to home" button on the auth screen.
- `app/globals.css`: appended dashboard polish (pill buttons, glow hero card, solid active nav).
- `UI_UPGRADE_PROMPT.md`: the exact-spec prompt for this design, in the same format as the Butterly prompt.

Run `cd apps/web && npm install && npm run typecheck && npm test && npm run dev`.
