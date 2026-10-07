# AGENTS.md — 《in the future》CTF Web challenge set

Two independent acts (`act1/`, `act2/`), no monorepo tooling, no lockfiles, no npm deps to install, no test suite. Docs and code comments are in Chinese.

## Verification (the only check that exists)

```bash
cd act1/backend && npm run check   # node --check on server.js, game.js, diary.js
cd act2/backend && npm run check   # node --check server.js
```

There are no tests, linters, or typechecks. `node --check` is the whole gate.

## Running

- **Act I**: `cd act1 && docker compose up --build` → http://localhost:3000/. Local bare `node server.js` only works for the pre-injection mainline: the sandbox branch needs `setpriv` to drop to uid/gid 1001, which usually doesn't exist on a dev host — don't debug the injection/sandbox path outside the container.
- **Act II**: `cd act2 && ./start.sh` (or `node backend/server.js`). No Docker, Node ≥ 18. Entry is `http://localhost:3000/gate.html`, not `index.html`.
- Flag comes from env at runtime (`GZCTF_FLAG`, e.g. `aicx{testflag}` in docker-compose). Never hardcode flags in source or frontend — Act II keeps the flag only in backend memory.

## Gotchas

- **Act II `package.json` lies twice**: name says "act1-backend" (copy-paste artifact) and declares a `ws` dependency that is an Act I leftover. The backend is zero-dependency; do **not** `npm install` or rely on `ws` — `node_modules` is intentionally absent.
- **Act II gate opens at UTC 2026-09-24 16:00** (Beijing 2026-09-25 00:00), hardcoded in `act2/backend/act2-gate.js`. Before then, `/act2.html` 302s back to `gate.html` unless you pass the test key (lives in backend code only). Don't "fix" this as a bug.
- **Act I build context matters**: build from `act1/` with `-f docker/Dockerfile` (CI does the same). `ruan-server/` contents only exist inside the image at `/home/ruan`; the sandbox whitelist (`ls cat openssl xxd …`) is enforced in `act1/backend/server.js` via `execFile` + `setpriv` — changes there affect the intended vulnerability surface.
- **Frontend has no build step**: `frontend/*.html` are single-file, inline CSS+JS, meant to run standalone. Act I's `index.html` runs the mainline fully without the backend.
- **CI (`gitlab-ci.yml`)**: builds every `act*/docker/Dockerfile` → tag `$CI_REGISTRY_IMAGE:<act>-latest`, and must pass `--provenance=false --sbom=false` (private registry rejects buildx attestation manifests with "blob unknown"). Keep those flags when editing the pipeline.
- Act II persists the "urge" counter to `act2/data/urge.json`; delete the file to reset. All other Act II state is in-memory (lost on restart).

## Game-design constraint

Puzzle logic, checks, and flags live **only in the backend** by design — don't move validation into the frontend HTML/JS (players can read it via F12).
