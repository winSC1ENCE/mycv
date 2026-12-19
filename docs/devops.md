# DevOps Guide - develop, test, merge, release

End-to-end workflow for contributing to `mycv`: how to branch a feature, run and
test the stack locally, merge via pull request, and release by merging into `main`,
which triggers the production deploy.

- **Local dev** → [`Makefile`](../Makefile) targets over Docker Compose.
- **Quality gates, build and deploy** → [`.github/workflows/pipeline.yml`](../.github/workflows/pipeline.yml), which calls the shared workflows of the public repo `winSC1ENCE/ci-workflows` (tag `@v1`).
- **Host & server ops** → the private ops runbook (`docs/runbook.md` in the private repo `winSC1ENCE/infra`).
- **System layout** → [`docs/architecture.md`](./architecture.md).

---

## 1. Overview

We follow **GitFlow**. Feature work merges into `develop`; releases promote
`develop` → `main`; every push to `main` deploys to production.

```
feature/<desc> ──PR──▶ develop ──release PR──▶ main ──merge──▶ deploy
   (or fix/<desc>)        │                       │               │
                          └── CI gate ────────────┴── CI gate     └── build → GHCR → SSH deploy
```

| Stage     | Action                           | What fires                                                   |
| --------- | -------------------------------- | ------------------------------------------------------------ |
| Develop   | commit on `feature/*` or `fix/*` | nothing (local)                                              |
| Integrate | open PR → `develop`              | `pipeline.yml` - lint, test, e2e, build (no push, no deploy) |
| Release   | open PR `develop` → `main`       | `pipeline.yml` - same gates                                  |
| Deploy    | merge into `main`                | `pipeline.yml` - gates → push GHCR → SSH deploy              |

> **Branching rules (non-negotiable).** Never commit or push directly to `main`
> or `develop`. `feature/*` and `fix/*` branch **from** `develop` and merge **back
> into** `develop` via PR. `main` only ever changes via a PR from `develop`.
> Delete the branch after merge.

---

## 2. Prerequisites

| Tool                    | Version | Notes                                                               |
| ----------------------- | ------- | ------------------------------------------------------------------- |
| Docker + Compose plugin | recent  | runs the whole stack                                                |
| `uv`                    | 0.9.x   | Python deps/runner (backend runs `uv run` **inside** the container) |
| Node                    | 22      | only needed for editor tooling; tests/build also run in CI          |
| `pre-commit`            | latest  | install the hooks once: `pre-commit install`                        |

```bash
git clone https://github.com/winSC1ENCE/mycv.git
cd mycv
cp .env.example .env      # dev defaults are fine; never commit .env
pre-commit install
```

---

## 3. Start a feature

Always branch from an up-to-date `develop`:

```bash
git switch develop
git pull
git switch -c feature/<short-description>     # bugfixes: fix/<short-description>
```

Commit with **Conventional Commits** - `type(scope): subject`, subject ≤ 50 chars,
imperative mood. Allowed types: `feat, fix, perf, refactor, docs, test, chore, ci`.
Claude-authored commits carry the trailer:

```
Co-Authored-By: Claude <noreply@anthropic.com>
```

---

## 4. Run & test locally

Start the full dev stack (Postgres + Django + Vue, hot reload). On first boot the
backend auto-runs migrations and seeds the CV data:

```bash
make up          # docker compose up --build
```

| URL | Service |
| --- | ------- |

| <

>             | Vue frontend (Vite HMR)            |
>
> | <http://localhost:8000/api/health/> | backend health (`{"status":"ok"}`) |
> | <http://localhost:8000/admin/> | Django admin |

Postgres is **not** exposed to the host - the backend reaches it over the Docker
network. Common day-to-day targets:

| Command        | Does                                                                |
| -------------- | ------------------------------------------------------------------- |
| `make logs`    | tail backend logs                                                   |
| `make migrate` | run Django migrations in the running container                      |
| `make seed`    | reload curated CV seed (`load_cv_seed --flush`) - wipes admin edits |
| `make seed-media` | dev only (`DEBUG`): demo media for a full radio test (`seed_dev_media`): photos in several sizes as cover and gallery, PDF references and scanned reports, demo certificates (one without file), hobbies, projects (code, woodwork, key only), milestones (year only, award with certificate, private), technologies per chapter (`git` hidden in the radio) and a 30-day key link. Run after `make seed`; rerun replaces the demo rows, `--remove` deletes them. |
| `make shell`   | Django shell in the container                                       |
| `make down`    | stop the stack                                                      |

Run any backend management command via `uv run` inside the container:

```bash
docker compose exec backend uv run python manage.py <command>
```

### Test & lint before pushing

These mirror the CI gates - run them locally so the PR is green first time:

```bash
make test        # backend pytest (100% coverage gate) + frontend vitest
make test-e2e    # Playwright E2E (boots backend + frontend)
make lint        # ruff + black --check + mypy + bandit  |  eslint + prettier --check + vue-tsc
pre-commit run --all-files
```

> The backend `pytest` gate requires **100% coverage** - a drop fails CI.

---

## 5. Open a PR into `develop`

```bash
git push -u origin feature/<short-description>
gh pr create --base develop --fill        # or open the PR in the GitHub UI
```

`pipeline.yml` runs on the PR (targets `develop` and `main`) and must be **fully green** before merge:

- **Backend** - `ruff`, `black --check`, `mypy`, `bandit`, `pytest` (100% coverage), Python 3.14.
- **Frontend** - `eslint`, `prettier --check` (`npm run format:check`), `vue-tsc` typecheck, `vitest`, `vite build`, Node 22. `uv` is pinned to 0.9.18 via `setup-uv` `version` in the pipeline; `backend/pyproject.toml` only sets the minimum (`required-version >=0.9.18`), because the shared lint-test workflow installs the latest uv.
- **Session probe** - `GET /api/auth/me/` answers 204 for anonymous visitors instead of 403, so `django.request` logs no WARNING per page view. The perf suite mocks it via `page.route` (vite preview has no backend).
- **Playwright E2E + a11y** - runs in parallel to the other gates, split into three jobs:
  `e2e (app)` (project `radio`, read-only, 3 workers, plus the performance suite),
  `e2e (admin)` (project `admin`, changes the DB, 1 worker, `--no-deps`) and
  `e2e (layout)` (project `chromium-scrollbars`, mocked API, 3 workers). Each job has its own DB.
  Locally `npm run test:e2e` runs radio and layout in parallel and the admin specs afterwards
  (about 4 min instead of 11).
- **Build** - both images are built, but only pushed on `main`. The deploy job never runs on a PR.

Merge after review, then delete the branch.

---

## 6. Release: `develop` → `main`

When `develop` holds a releasable set of changes:

```bash
gh pr create --base main --head develop --title "release: vX.Y.Z" --fill
```

The release PR body lists the changes since the last tag, migrations, new dependencies
and post-deploy steps. Merge once CI is green. The ruleset "Protect main and develop"
requires a PR and the checks `backend / lint-test`, `frontend / lint-test`, `e2e (app)`, `e2e (admin)` and
`e2e (layout)`, so a red release PR cannot be merged. **The merge deploys to production.**
`main` is always deployable and only ever advances via this release PR - never a direct commit.

After the deploy is healthy, tag the merge commit on `main` and create a GitHub release
(SemVer: minor for features, patch for fixes only):

```bash
git fetch origin main
git tag -a vX.Y.Z origin/main -m "vX.Y.Z"
git push origin vX.Y.Z
gh release create vX.Y.Z --title "vX.Y.Z <title>" --notes-file notes.md
```

The tag only names the release; the deployed image is still identified by its commit SHA.

---

## 7. Deploy

**A push to `main` (the merge of the release PR) is the only thing that deploys to
production.** The tag is set afterwards and triggers nothing. `pipeline.yml` runs these jobs in order on `main`:

1. **`backend`, `frontend`, `e2e`** - the quality gates on the merged commit.
2. **`build`** - builds `mycv-backend` and `mycv-frontend` and pushes them to **GHCR**
   tagged with the full commit SHA (and `main`).
3. **`deploy`** - calls `deploy-ssh.yml@v1`: SSH to the server with a forced command
   (`deploy-dispatch`), the server pulls the images of exactly this SHA, applies the
   compose file, waits for the health check and rolls back on failure. Environment
   `production`, secrets `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` are repository
   secrets passed by `pipeline.yml`; `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_URL` are
   variables of the environment `production`.

**Stacks (since 2026-12-04):** `main` deploys to the app `cvneu` (host `cv.bynico.ch`, own
database). The old stack `mycv` (host `cv.chlous.top`) is frozen at tag `v1-pre-umbau` and is
no longer deployed by the pipeline. Project name and ports of a stack come from its `.env`
on the server (`COMPOSE_PROJECT_NAME`, `BACKEND_PORT`, `FRONTEND_PORT`); the defaults in
`docker-compose.prod.yml` match the old stack.

Watch the run and verify:

```bash
gh run watch                                   # or the Actions tab on GitHub
curl https://<your-domain>/api/health/         # {"status":"ok"}
curl https://<your-domain>/api/ready/          # {"status":"ready","db":"ok"}
```

**Manual re-run:** `pipeline.yml` supports `workflow_dispatch`. Run it on `main` from the
Actions tab to re-deploy without a new commit.

Host setup, SSH/secrets configuration, backups, and manual-deploy fallback live in
the private ops runbook (`docs/runbook.md` in the private repo `winSC1ENCE/infra`) - not duplicated here.

---

## 8. Reference & troubleshooting

### Make targets

| Target                                       | Purpose                            |
| -------------------------------------------- | ---------------------------------- |
| `make up` / `make down`                      | start / stop the dev stack         |
| `make logs`                                  | tail backend logs                  |
| `make migrate` / `make seed` / `make shell`  | DB migrate / reseed / Django shell |
| `make test` / `make test-e2e`                | unit+coverage / Playwright E2E     |
| `make lint`                                  | all backend + frontend linters     |
| `make build-backend` / `make build-frontend` | build production images locally    |

### Common issues

| Symptom                          | Cause / fix                                                                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merged into `main` but no deploy | Check the run of `pipeline.yml` on `main`: a red gate (`backend`, `frontend`, `e2e`, `build`) stops the deploy job.                                               |
| Deploy job fails right away      | Repository secrets `DEPLOY_SSH_KEY` or `DEPLOY_KNOWN_HOSTS` missing, or the variables of environment `production` are not set (Settings → Secrets and variables). |
| `make seed` wiped admin edits    | `load_cv_seed --flush` is destructive - only run on a fresh/dev DB, never after curating content via the admin UI.                                                |
| Coverage gate fails              | Backend `pytest` requires 100%; add tests for new lines.                                                                                                          |

> **Security reminders.** Never commit `.env` or any secret. Never push directly to
> `main`/`develop`. Never bypass the gates (`--no-verify`, disabling analysers).
