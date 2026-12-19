# mycv — Interactive CV

Full-stack interactive CV built as a senior-engineering reference build:
Vue 3 + Django REST + PostgreSQL behind Docker and a reverse proxy.

> **Stack** — Django 5 + DRF · Vue 3 + Vite + TypeScript · PostgreSQL 16 · Docker · WeasyPrint + pypdf
> **Quality** — 100% backend coverage · mypy strict · ESLint + Prettier · Playwright + axe-core

> _Self-host on any Docker-capable VPS behind a reverse proxy. Configure `your-domain.tld` in `.env` and `Caddyfile.example`, then push the deploy workflow._

---

## Features

- **Bilingual content** (EN / DE) at the data-model level
- **Public site**: the CV radio at `/` (`frontend/src/radio`). The former start page `/classic` and the funny themes (Dog, Virus, Power) were removed; `/classic` answers `301` to `/`
- **Sensitive-data redaction** — 5 person fields (email, phone, address, marital status, DOB) and certificate file URLs are placeholders until a valid `AccessKey` token is supplied via `?key=…`
- **Admin CV endpoint** `/api/admin/cv/` returns unredacted data for authenticated staff
- **Custom Vue admin panel** (no Django admin UI for content edits), rebuilt in U3 in the look of the radio: sidebar (drawer on phones), light and dark, autosave with a status pill and optimistic locking, delete with an undo toast instead of a dialog. Ten pages: Overview (`/admin`), Chapters (`/admin/kapitel`, with their certificates and speech texts), Stack (technologies with level, languages with CEFR), Person (contact, texts, photos, links), Design (radio palette, PDF defaults), Applications (`/admin/bewerbungen`: README, letter, access link, PDF export and a status Draft, Sent, Interview, Closed), Media library, Legal (imprint, privacy sections), Audio (`/admin/audio`, spoken track) and Access links. The person's radio palette is applied to the admin on every page. Old admin paths redirect to the new pages. Contract and status: [`docs/concept/admin-umbau.md`](docs/concept/admin-umbau.md)
- **Spoken radio track** (U5) - per chapter, station, intro and outro a bilingual speech text with draft, approved, generated and stale states, a repetition check, and pre-generated ElevenLabs MP3 clips cached by content hash. Generation only after a cost plan and an explicit confirmation (dry run without `ELEVENLABS_API_KEY`); clips are served from this server with the chapter's visibility (key chapters signed), byte ranges and an admin switch that keeps the radio silent while off. Contract: [`docs/concept/audio-contract.md`](docs/concept/audio-contract.md)
- **Media attachments** — certificates and experiences accept image or PDF; projects accept up to 6 images with reorder controls
- **Image lightbox** + **PDF card** previews (shared `ImageLightbox` + `MediaPreview` components)
- Drag-and-drop reordering, image upload with crop, file validation, Esc-to-close admin modals
- Server-rendered **PDF export** via WeasyPrint (admin-only, EN/DE) - the full CV in a modern two-column layout, a **Certificates PDF** bundling the documents attached to work/education chapters into one file (a CI header per entry; image attachments converted to a page, PDF attachments merged in verbatim via `pypdf`), plus per-application documents (below). Triggered from the **Export** card on the admin overview (defaults are set on the Design page).
- **Application documents** - an admin **Applications** section (one bundle per application with a status: draft, sent, interview, closed) for the per-application *README* cover doc and the motivation letter, both authored in bilingual (EN/DE) Markdown with **Mermaid diagrams** (rasterized to PNG for the PDF), `{{placeholder}}` tokens (access link/expiry auto-filled from the linked `AccessKey`), native version/updated/reference badges, per-language PDF export, and all four PDF exports (CV, Certificates, README, Letter) sharing the same corporate header design - a Motivation Letter export can optionally append the README PDF in front of it as one combined document
- **SEO**: JSON-LD Person schema, OG + Twitter tags, sitemap.xml, robots.txt
- **WCAG 2 AA** accessibility (enforced in CI via axe-playwright)
- Optional **Sentry** integration (DSN-gated; no-op without)
- `/api/health/` + `/api/ready/` probes; JSON-structured logs in prod

---

## Architecture

```
Internet → Reverse proxy (host) → Vue SPA (Docker) → Django REST API (Docker) → PostgreSQL (Docker)
```

Three Docker containers (`db`, `backend`, `frontend`) sit behind a host-level reverse proxy
(Caddy is the assumed default, Nginx/Traefik work the same way). The frontend is a Vite-built
SPA served by nginx-alpine; the backend is Django + DRF served by `gunicorn` in prod, the
Vite dev server in dev. Sensitive endpoints (`/api/admin/cv/`) require an authenticated
staff session; public endpoints redact sensitive fields unless a valid `AccessKey` is passed.

See [`docs/architecture.md`](docs/architecture.md) for the full request-flow diagrams, theming,
auth, and security details.

---

## Quickstart — Docker

```bash
cp .env.example .env             # fill in SECRET_KEY, POSTGRES_PASSWORD
make up                          # starts db + backend + frontend
# →  http://localhost:3000        (Vue frontend)
# →  http://localhost:8000/api/   (Django API)
# →  http://localhost:8000/django-admin/ (Django admin)
```

The backend container auto-runs `migrate` and `load_cv_seed` on first boot, so the site is populated immediately.

## Quickstart — without Docker

Two terminals.

**Terminal 1 — Backend** (uses SQLite by default):
```bash
cd backend
uv run python manage.py migrate
uv run python manage.py load_cv_seed
uv run python manage.py createsuperuser
uv run python manage.py runserver
```

**Terminal 2 — Frontend**:
```bash
cd frontend
npm install
npm run dev
```

Visit http://localhost:3000.

---

## Common commands

| Command | What it does |
|---|---|
| `make up` / `make down` | Start / stop the dev stack |
| `make migrate` | Run Django migrations in the running container |
| `make seed` | Reload the curated CV seed JSON |
| `make seed-media` | Dev only: add demo photos (several sizes), PDFs, certificates, hobbies, projects, milestones and print a key link (`seed_dev_media`, rerun replaces, `--remove` cleans up) |
| `make shell` | Open a Django shell |
| `make test` | Backend (pytest, 100% coverage) + frontend (vitest) |
| `make test-e2e` | Playwright E2E + accessibility tests |
| `make lint` | ruff + black + mypy + bandit + eslint + prettier + vue-tsc |
| `make build-backend` / `make build-frontend` | Production Docker images |

---

## Testing

```bash
make test               # backend (pytest --cov, 100%) + frontend (vitest)
make test-e2e           # Playwright E2E + axe-core a11y
make lint               # ruff + black + mypy + bandit + eslint + prettier + vue-tsc
```

Backend coverage is gated at 100%; frontend type-check via `vue-tsc --noEmit`.
Individual suites:

```bash
docker compose exec backend uv run pytest --cov --cov-report=term-missing
cd frontend && npm run test -- --run
```

---

## Repository layout

```
mycv/
├── backend/                      # Django + DRF + uv
│   ├── apps/
│   │   ├── cv/                   # Person, Chapter, Skill, Certificate, …
│   │   ├── accounts/             # Custom User + session auth
│   │   └── exports/              # WeasyPrint PDF + sitemaps
│   ├── config/settings/          # base / dev / prod / test
│   ├── templates/exports/        # cv + readme html/css for the PDFs
│   ├── static/fonts/             # Inter + JetBrains Mono
│   ├── pyproject.toml
│   └── Dockerfile                # multi-stage; non-root in runtime
├── frontend/                     # Vue 3 + Vite + TS
│   ├── src/
│   │   ├── api/                  # Typed wrappers (exports, admin, auth)
│   │   ├── components/{base,admin}/
│   │   ├── composables/          # usePageMeta, useAutosave, useAdminPalette, useAccessKey
│   │   ├── stores/               # Pinia: cv, locale, auth
│   │   ├── views/{LoginView,NotFoundView,admin/*}
│   │   ├── locales/{en,de}.json
│   │   └── styles/{tokens,normal,app}.css
│   ├── tests/{unit,e2e}/
│   └── Dockerfile                # multi-stage; nginx-alpine runtime
├── docs/
│   ├── architecture.md
│   └── erd.md
├── design/poc/                   # static radio design prototype (not deployed)
├── scripts/                      # backup.sh + systemd units
├── .github/workflows/{ci,deploy}.yml
├── docker-compose.yml            # dev
├── docker-compose.prod.yml       # prod (no exposed ports except via reverse proxy)
├── Caddyfile.example
└── Makefile
```

---

## Documentation

| Doc | Purpose |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | Stack overview, request flows, theming, auth, security |
| [`docs/erd.md`](docs/erd.md) | Mermaid ERD + schema conventions |
| Ops runbook (private repo `winSC1ENCE/infra`, `docs/runbook.md`) | Server, deploy, rollback, backup and restore for cv.bynico.ch |
| [`docs/devops.md`](docs/devops.md) | Branching (GitFlow), local dev/test, releasing `develop → main`, and triggering a deploy via tag push |
| [`docs/concept/audio-contract.md`](docs/concept/audio-contract.md) | Spoken radio track (U5 wave 1): data model, API, radio clip player, status |
| [`docs/concept/umbaukonzept.md`](docs/concept/umbaukonzept.md) | Draft concept for the rebuild (radio frontend, content model, PDF, admin, audio); decisions in [`antworten.md`](docs/concept/antworten.md) |

---

## License

[MIT](LICENSE) © Nicolas Mischler.

---

## Status

All planned iterations are complete (Phases 1–5) plus a series of follow-up refactorings:

- **Phase 1** — Public read-only CV; Vue + Django + DRF; 100% coverage; CI
- **Phase 2** — Custom Vue admin panel, session auth, `django-axes`, file upload + crop
- **Phase 3** — PDF export (WeasyPrint + QR), SEO (JSON-LD, sitemap), Dog Mode polish
- **Phase 4** — Prod stack (`docker-compose.prod.yml`, CSP, Sentry, JSON logging, deploy workflow, nightly backups)
- **Phase 5** — Playwright E2E + axe-playwright; full docs; expanded README
- **Sensitive data + AccessKey flow** — 5 person fields and certificate URLs gated by `?key=` token
- **Admin endpoint** — `/api/admin/cv/` returns unredacted data for staff users
- **Media everywhere** - Certificate FK to `MediaAsset`; chapter media (`ChapterMedia`: cover, attachment, gallery)
- **UX polish** - flat SVG icons (`Icon.vue`), modernised `Sensitive` blur + lock chip
- **Removed (#173)**: `/classic`, Dog/Virus/Power themes, Easter eggs and the admin views for experiences, education, projects and the old timeline (replaced by Chapters)
- **Application documents** - **Applications** (README) and **Motivation Letters** admin sections: bilingual Markdown with Mermaid (rasterized to PNG so WeasyPrint renders it), `{{placeholder}}` tokens, native version/updated/reference badges, sortable list with inline editors, per-language PDF export, and a cross-link from each application to its motivation letter
