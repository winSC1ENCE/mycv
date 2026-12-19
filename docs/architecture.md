# Architecture

`mycv` is a fully-separated frontend/backend application that doubles as a personal CV showcase and as a senior-engineering portfolio.

## Overview

```
                ┌──────────────────────────────────────────────┐
                │                Browser                       │
                └─────────────────────┬────────────────────────┘
                                      │ HTTPS
                                      ▼
                ┌──────────────────────────────────────────────┐
                │   Caddy (host) - TLS + security headers      │
                └─────────────────┬───────────────────┬────────┘
                                  │                   │
                  127.0.0.1:3000  │     /api/* /django-admin/* /static/* /media/*
                                  │                   │
                                  ▼                   ▼
                         ┌─────────────────┐ ┌──────────────────┐
                         │  Vue 3 + nginx  │ │  Django + DRF    │
                         │  (frontend)     │ │  + gunicorn      │
                         └─────────────────┘ └────────┬─────────┘
                                                     │ TCP, internal
                                                     ▼
                                            ┌──────────────────┐
                                            │  PostgreSQL 16   │
                                            │  (no port expose)│
                                            └──────────────────┘
```

All containers join one Docker network. Postgres is **never** bound to a host port. Caddy on the host reaches the app containers via `127.0.0.1` only.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Backend framework | **Django 5.2** | Mature ORM, built-in admin, batteries-included security |
| API | **Django REST Framework + drf-spectacular** | Industry-standard; auto-generated OpenAPI schema |
| Database | **PostgreSQL 16** | Production-grade; SQLite for tests + E2E |
| Auth | DRF SessionAuthentication + CSRF + `django-axes` | Browser-friendly; no JWT token plumbing required |
| PDF | **WeasyPrint** + `segno` (QR) | Browser-quality typography; ATS-friendly real text |
| Frontend framework | **Vue 3** (Composition API + `<script setup>`) | Reactive, ergonomic, strong TS support |
| Build | **Vite 6** | Sub-second HMR; ESM-native |
| State | **Pinia** | Replaces Vuex; first-class TS types |
| Forms | **zod 4** | Schema validation of the login form (`safeParse`), the admin saves through the DRF serializers |
| i18n | **vue-i18n** | DE / EN; locale persisted to localStorage |
| SEO | **`@unhead/vue`** | Reactive `<head>` injection per route |
| Drag-and-drop | **vue-draggable-plus** | Active Vue-3-first port of Sortable.js |
| Animation | **GSAP + ScrollTrigger** | Respect `prefers-reduced-motion` |
| Reverse proxy | **Caddy** (already on host) | Automatic TLS, simple config |
| CI/CD | **GitHub Actions + GHCR** | First-class Docker support, free for public repos |
| Observability | **Sentry** (optional) + JSON logs | No-op when `SENTRY_DSN` unset |

## Request flows

### Public CV (most common)

```
GET /  →  Caddy  →  Vue (nginx serves dist/)
            │
            ├── HTML page boots Vue
            ├── cvStore.load() fetches /api/cv/
            └── /api/cv/  →  Caddy  →  Django  →  Postgres
                                       │
                                       └── PersonDetailSerializer returns
                                           full nested CV payload in one call
```

### Admin chapters (frontend)

`/admin/chapters` (`views/admin/chapters/`) lists chapters grouped by kind with a visibility badge, filters (`?kind=`, `?visibility=`), and one form for create/edit (DE and EN side by side, title autofocus, Enter saves, per-field errors from 400 `{field: [message]}`). Dates follow the precision (year, month+year, full date); an empty end ("until today" checkbox) is sent as `null`, a hobby may have no start. API module `api/adminChapters.ts` (`/api/admin/chapters/`), state in a Pinia store. Texts live in `chapters/locales/{de,en}.json` and are merged at runtime (`registerLocales.ts`, called by the layout and the view), so the shared locale files stay untouched until the visual redesign.

### Admin frontend (U3)

`views/admin/AdminLayout.vue` is the shell (sidebar, theme, save-status pill, undo toast). It loads the person's `radio_palette` tokens once on startup (`designApi.load`, `useAdminPalette`) and applies them as CSS variables on the admin root, so every admin page shows the chosen palette. One folder per page under `views/admin/` (`overview`, `chapters`, `stack`, `person`, `design`, `applications`, `media`, `legal`, `audio`, `access`), each with its own locale files merged at runtime (`registerLocales.ts`); API modules in `api/admin/`; shared building blocks in `components/admin/ui/` (see its README) and the composables `useAutosave`, `useSaveStatus`, `useUndoToast`, `useAdminTheme`, `useAdminPalette`. The application list and detail show and edit the status with `SegControl`.

### Admin write

```
POST /api/certificates/  →  Caddy  →  Django
                                      │
                                      ├── CsrfViewMiddleware validates X-CSRFToken header
                                      ├── SessionAuthentication validates session cookie
                                      ├── IsAdminOrReadOnly permission
                                      ├── CertificateWriteSerializer validates payload
                                      ├── PersonOwnedCreateMixin auto-fills the FK
                                      └── perform_create → save → 201
```

### Chapter admin API

`/api/admin/chapters/` (list, create) and `/api/admin/chapters/<id>/` (get, patch, put, delete), staff-only (`IsAdminUser`), in `apps/cv/admin_chapters.py`. Reads give all fields of the public chapter contract (`docs/concept/api-chapters.md`) plus `show_in_pdf`, `technology_ids`, and `visibility` may be `private`. Since U3 there is no `is_published` for chapters ("unpublished" is `private`) and `slug` is read-only (generated from the title for every kind). The owner is always the default person (not writable). Validation: `start` required unless `kind=hobby`, `subtype` must fit the kind (milestone: award/transition/other, project: code/woodwork, else empty), `end` not before `start`; `end` is normalised by `end_precision` on save. Filters `?kind=` and `?visibility=`; the list is paginated like the other endpoints. Deleting a chapter that still has media returns 409. Media is managed by the separate chapter media API below.

### Admin rebuild API (U3)

Contract: `docs/concept/admin-umbau.md`. All in `apps/cv/` (`views.py`, `serializers.py`, `urls.py`):

- `GET /api/cv/` and `/api/admin/cv/` additionally return `stack` (technologies with `show_in_radio`, fields `name`, `level`, `category`, in admin order), `languages` (`code`, `name`, `name_de`, `cefr`), `palette` (tokens of `Person.radio_palette`: `name`, `accent`, `work`, `school`, `life`, `bg`, `surface`, `ink`, `muted`) and `radio_palette`. `skill_categories` stays for old clients.
- `/api/languages/` (public read, staff write, optimistic lock), `/api/admin/privacy-sections/` (staff CRUD, optimistic lock, body at most 4000 characters) and `/api/privacy-sections/` (public, visible sections in order, unpaginated).
- `Technology.level` (1-5) is writable, `slug` is read-only. Certificates require `chapter` on create and update (legacy rows without chapter are listed with `?orphans=1`, `?chapter=<id>` filters; both staff-only).
- `/api/media-assets/` returns `usage` (`{type: chapter|certificate|person, id, label}`), filters `?kind=` and `?unused=1`, and writes the credit fields (licence, author, source) with the same validation as the chapter media API.
- `GET /api/cv/pdf/options/` (staff) returns `palettes` as a map `name -> tokens` (the eight colour tokens, in `palettes.toml` order); the admin Design page loads the picker from it (no copy in the frontend).
- `/api/media-assets/` also takes `?search=` (file name, alt text, author); `DELETE` answers 409 while a chapter still uses the file. Certificate usage entries carry `chapter_id`. The admin chapter payload lists all certificates of a chapter, published or not, so list badges are correct.
- The locked serializers of `Language` and `PrivacySection` declare `expected_updated_at` (write only) in the OpenAPI schema.
- `Readme.status` (`draft`, `sent`, `interview`, `closed`, default `draft`, migration 0035) is part of the readme API; `/api/admin/readmes/` filters by `?status=`. The admin overview ignores closed applications for "open application without letter".
- `DELETE /api/access-keys/<id>/` returns 409 while the key is active and not expired; `label` is required.

### Chapter media admin API

`/api/admin/chapters/<chapter_id>/media/` (GET list, POST) and `/api/admin/chapters/<chapter_id>/media/<id>/` (PATCH, DELETE), staff-only, in `apps/cv/admin_chapter_media.py` (own module, registered with two `path()` lines in `apps/cv/urls.py`). Each entry is `{id, role, order, media: {id, kind, url, alt_text}}`; `id` is the `ChapterMedia` link, `media.url` is built by `media_access.media_url` with staff access (plain for public files, signed `?sig=` otherwise). POST takes either `media_id` (link an existing `MediaAsset`; the same asset twice in one chapter gives 400) or a multipart `file` (new `MediaAsset`, `kind` derived from the extension), plus optional `alt_text`, `role` (default `attachment`) and `order` (default: after the last one). Uploads: extensions png, jpg, jpeg, gif, webp (image) and pdf (document), at most 10 MiB, else 400. PATCH changes `role`, `order` and the `alt_text` of the asset. DELETE removes only the link; the asset and its file stay. **Cover rule:** a chapter has at most one `cover`; setting a new cover (POST or PATCH) turns the previous one into `gallery` (never a 400). Frontend: `ChapterMediaSection.vue` in the chapter form (active only for a saved chapter): thumbnail list, role select, alt text, up/down buttons (the orders are rewritten as 0..n-1), remove (link only), file chooser and drag and drop, no extra dependency; API functions `chapterMediaApi` in `api/adminChapters.ts`, texts under `adminChapters.media` in the chapter locales.

The go-live check `check_chapters` and the take-over code `adopt_legacy` are gone with the old tables (story #174). The take-over of migration 0019 lives frozen in `apps/cv/migrations/_legacy_chapters.py`.

### PDF export

```
GET /api/cv/pdf/?lang=de&design=a&palette=Aqua%20Rosa&variant=onepager|full&projects=slug1,slug2&base_url=…
                                     →  Django (CvPdfView, staff-only / IsAdminUser)
                                        │
                                        ├── Load published Person (prefetched)
                                        ├── cv_design.build(): ORM to plain dataclasses (+ cv_extras.toml)
                                        ├── cv_design.render_html(): templates/exports/cv_design/<design>.html
                                        ├── WeasyPrint HTML(...).write_pdf(metadata=...)
                                        └── HttpResponse with Content-Disposition: attachment
```

Exposed only in the admin SPA (Timeline view → `📄 PDF EN` / `📄 PDF DE`); the
public site has no download button. Renders the one-pager in EN or DE, design `a` (radio display) or `b` (template, one-pager only), palette from `apps/exports/palettes.toml` (default Salbei). The header line under the title is editable in the admin (`Person.tagline` / `tagline_de`, at most 70 characters, parts separated by `·`; empty uses the default claims from `cv_extras.toml`). The one-pager adapts to long CVs (`cv_design.fit_onepager`): two bullet lines per job, then one, then compact entries (organisation on the title line), then none, taking the first step for which `layout_ok` passes (one page, text inside the sheet, no overlap, no line under the side column, minimum gap between entries). Design b only lowers the bullet lines (2, 1, 0 per job; no compact entries, its columns are narrow). `layout_ok` also gets the texts that must be on the page (`expected_texts`: titles, organisations, bullet lines, skills, certificate), because WeasyPrint silently drops what does not fit into an absolutely positioned column; a missing text counts as not fitting, so no entry is cut off unnoticed. Description text: markdown links `[text](url)` become clickable `<a>` links (only `http(s)` and `mailto`, anything else shows the text only; the person summary shows the link text), and a line ending in `:` with a sub list (indented, or list items right below a plain heading) becomes one line `Heading: a; b; c`. The static education line of `cv_extras.toml` (`other_education`) is gone, the education chapters cover it; the Zertifikat/Certificate heading only appears when there is a certificate. The numbers and letters in the timeline discs are placed by measured per-glyph offsets (`_tag_shift`, `_TAG_DX`). **Data source (story #172):** `cv_design.load_source` and `exported_chapters` read the entries from `Chapter` only (`work` as Berufserfahrung, `education` as Ausbildung, `project` as Projekte, `hobby` as Hobbys/Interessen). `apps/exports` no longer imports or reads `Experience`, `Education`, `Project` or `TimelineEntry` (the models stay until the removal story). Visibility: `private` chapters are never exported (the `is_published` filter is gone, visibility only); `key` chapters are exported because the export is staff-only (a staff user holds every key, same rule as the staff view of the API); `public` always. Milestones are not exported (the CV timeline shows work and education; the milestones live in the radio). **Skills and languages (admin rebuild, contract item 4):** `cv_design._skill_groups` reads `Technology` (published, `show_in_radio`, admin order) and `Language`, never `Skill`/`SkillCategory`. Group = `Technology.category` (groups in order of their first technology), technologies without category form the last group "Weitere" / "Other", the bars show `Technology.level`; languages in admin order with name / `name_de` and bars from the CEFR level (A1 1, A2 2, B1 3, B2 4, C1 and C2 5). Certificate and person data are unchanged. Work and education run newest first (ties by admin order), projects and hobbies in admin order. The period line and the timeline follow `start_precision`/`end_precision` (year `2019`, month `03/2019`; a year-precise start is 1 January, a year-precise end is drawn at 95 % of that year; `end` empty means present / heute). Station labels use `short_title` (language aware) before the `[short]` table in `cv_extras.toml`; interests come from `hobby` chapters if there are any, else from `cv_extras.toml`. `projects=slug` is matched against `Chapter.slug` (project chapters; unique per person, generated from the title on save if empty, migration 0021 takes over the slug of the adopted `Project` row); `GET /api/cv/pdf/options/` and the validation of unknown slugs read the same chapters (exported, with a slug). The admin chapter API only reads `slug` (generated from the title, unique per person); the public chapter API delivers it for every chapter. The certificates PDF reads `ChapterMedia` with role `attachment` of the exported work (first) and education chapters (no fallback to `Experience.media`/`Education.media`). `sitemap.xml` lists only the start page `/` (the former `/projects/<slug>` section read the old `Project` table; chapters have no pages of their own). `variant=full` (design `a` only) gives the multi-page version without the one-pager page (full descriptions, technologies, footer with page numbers; projects flagged "Im PDF anzeigen", certificates stay their own PDF). Optional `projects=slug1,slug2` (full only) replaces that selection for one export, in the given order; unknown slugs give 400. **Defaults per person:** `Person.pdf_design` (`a`/`b`), `pdf_variant` (`onepager`/`full`) and `pdf_palette` (name from `palettes.toml`, empty means the same palette as `Person.radio_palette`, see `cv_design.pdf_palette_name`) are set in the admin (Person view) and validated in the model and in `PersonWriteSerializer` (only known values, `full` only with design `a`). When `design`, `variant` or `palette` are missing from the query, the export uses these values; explicit parameters win (an explicit `variant=full` ignores a stored design `b`; a stored palette that no longer exists falls back to the default). `inline=1` returns `Content-Disposition: inline` instead of `attachment` (preview); the Dashboard opens it in a new tab from a Blob URL. `GET /api/cv/pdf/options/` also returns `person_default` so the Dashboard starts with the person defaults; the browser (`localStorage`) only remembers values changed on purpose. **Palette check:** `apps/exports/contrast.py` computes relative luminance and contrast ratio per WCAG 2.1 (SC 1.4.3); the tests render every palette in every design (DE and EN) and pin which text pairs miss AA (the accent colour as text and white on the `work`/`school` badge colours).

## Theming

Two independent stylesheets share a single set of CSS custom properties:

- `src/styles/tokens.css` - design tokens (`--space-*`, `--radius-*`, `--font-*`, motion)
- `src/styles/normal.css` - flat corporate palette under `[data-theme="normal"]`
- `src/styles/dog.css` - comic B&W palette under `[data-theme="dog"]`

The active theme is applied to `<html data-theme="...">` by `useThemeStore`, persisted to `localStorage`. **Contrast ratio is ≥ 4.5:1 in both themes** - enforced by `@axe-core/playwright` in the E2E suite.

## Radio frontend (CV Radio bynico.ch)

New public start page at `/` (route `home`, lazy, `meta.layout = 'radio'`). The old `HomeView` was removed with story #173: `/classic` answers `301` to `/` (`frontend/nginx.conf`, `Caddyfile.example`; router fallback `redirect: "/"`), `/projects/:slug` is gone (nothing in the radio links to it), and so are the funny themes, the Easter eggs and the admin views for experiences, education, projects and the old timeline. `/radio` redirects to `/`. The radio looks and behaves like the POC `design/poc/index.html` (fixed frame, six stations, time travel, noise visual and audio); the spoken track plays pre-generated MP3 clips through `radio/audio/clipSpeech.ts` (see "Radio audio track (U5)"); without audio it behaves exactly like the no-op `SpeechPort`. All code lives in `frontend/src/radio/`.

- Data: `GET /api/cv/` field `chapters` (contract `docs/concept/api-chapters.md`) via the existing client (`api/client.ts`, access key from `?key=` / `localStorage`). Outside production a missing field or failing request falls back to `radio/fixtures/chapters.json`; in production this is an error state.
- `radio/chapters.ts`: pure logic. Lane mapping (`work`, `education`, `hobby`, `project`, `milestone`), stable sort (`order`, `start` descending, hobbies without `start` last, ongoing first, `id`), date format by precision (`1998`, `03/1998`, `04.03.1998`, `end=null` shows "bis heute" / "present"). `key` chapters are filtered again client-side when `access_granted` is false.
- Stores (Pinia): `radioChapters` (data, language dependent `model`, key reload), `radioPlayer` (runs the core controller, see below), `radioTime` (time travel), `radioSound` (noise, sound switch, `audio/`), `radioTheme` (light/dark, key `mycv:radio-theme`).
- Palette (#48): the CV payload `palette` (tokens of `Person.radio_palette`) is applied at runtime by `core/palette.ts` as inline custom properties on `.radio-root` (`--accent`, `--k-work`, `--k-school`, `--k-life`, `--bg`, `--surface`, `--ink`, `--muted`, `--accent-ink` = white or the palette ink when white has less than 3:1 on the accent); everything else is derived in `styles/tokens.css` with `color-mix`. Dark rule: only accent and lane tones are set, `bg`/`surface` derive from the accent (7 % / 9 % over near black, as in `tokens.css`), ink and muted are fixed light greys; the `theme-color` meta follows the palette. Without palette (loading, invalid tokens) the static `tokens.css` applies, which equals the default "Salbei" (`palettes.toml`). Stack and languages: `stack` is sorted by level descending (stable, admin order inside a level, as before), `languages` keep admin order, no fallback to `DEFAULT_PROFILE` (fixtures and tests only). `--radio-*` custom properties scoped to `.radio-root`, dark via `data-radio-theme`; the site-wide `data-theme` is neither read nor changed. `App.vue` hides the site header and footer when the route has `meta.layout === 'radio'` (no CSS `:has` trick). `HomeNotice` shows a dismissible `role=status` toast for an invalid or expired `?key=`; `HomeFooter` always links to `/datenschutz` and the public mail address (`mailto:`). Phone and address are never shown. The page title is `CV Radio bynico.ch` and `lang` follows the radio language. No analytics, no new storage key: theme `mycv:radio-theme`, language from the global locale store, access key `mycv:access_key`; the POC keys `rm-lang` and `rm-theme` are not read; signed media URLs are never stored.
- Accessibility: one `<main>`, `aria-live` on the display and the caption, native modal `<dialog>` for the key, the player is a `role=dialog` with `inert` home and focus return, roving keys on the lanes (`role=slider`), `prefers-reduced-motion` respected (visual only; the noise keeps playing as in the POC), exactly one internal scroll container (`.pbody.scrolls`, `.app` on low screens).
- POC port (done, integration strand `radio-poc-integrate`): the radio is rebuilt to match `design/poc/index.html`. Contracts (`radio/player/ports.ts` with `FxPort` and `SpeechPort`, `radio/stations.ts`, `radio/testids.ts`, namespaces `radiodomain`, `radiohome`, `radioplayer`, `radiotime`), decisions, API mapping and deliberate deviations: `docs/concept/radio-poc-port.md`; binding plan: `docs/concept/plan-radio-poc.md`. POC baselines and the layout stability harness live in `frontend/tests/e2e/` (`__poc__`, `helpers`, `radio-layout-stability.spec.ts`, `radio-poc-visual.spec.ts`; all of them run).
- POC port, core logic (`frontend/src/radio/core/`, Vue-free, strand `radio-core-logic`): `machine.ts` is a pure `reduce(state, event) -> {state, effects}` (hand-over swap 230 ms, signal dip 360 ms, needle sweep 520 ms, hold 260 ms, warp step 60 ms, token against late timers, auto advance at `durOf = clamp(len(line) * 55 + 3500, 6000, 10500)` ms, `DATA_CHANGED` keeps the current chapter, `FILTER_CHANGED` re-selects). `controller.ts` runs the effects on a `Clock` (`FakeClock` in tests), calls `FxPort` and `SpeechPort` (no-op speech: `audioDone` stays true) and clears every timer on `LEAVE`. `mapping.ts` builds the model from the API chapters: six stations (texts derived from chapters and person; stack and languages come from the CV payload via `profileFromApi` in `profile.ts` without fallback, the summary from the person or the static text), four lanes (work, education, hobby, milestone; `project` woodwork -> hobby, code and unknown -> work; `milestone` has its own lane and is drawn as a point, showing only its start date), dynamic axis `y0 = min(1984, earliest start)`, `y1 = year + 1`, decade ticks, short title (`short_title`, else organisation for work, else title), date by precision (`year` shows the year only), numbering and hue `(i * 47) % 360`. Without access key the key chapters are missing in list, numbering, duration and lanes. `filter.ts` (lane chips: all -> only k -> k off -> all), `pick.ts`, `roll.ts` (flip clock, at most 7 steps in 380 ms), `warp.ts`, `format.ts`, `text.ts` (lookup in `locales/domain.{de,en}.json`, namespace `radiodomain`). The development fixture is loaded by dynamic import under `!import.meta.env.PROD` only and does not reach the production bundle; `fixtures/poc-chapters.json` holds the 22 POC chapters (7 key hobbies) for parity tests. The store `radioChapters` exposes the language dependent `model`. Tests: `tests/unit/radioCore*.spec.ts`.
- POC port, home (strand `radio-poc-home`): `views/RadioView.vue` is now the fixed POC frame. `html.radio-lock` (`composables/useScrollLock.ts`, counted, set in `onMounted`, removed in `onUnmounted`) freezes the page only while the radio is mounted; `/classic` and the admin never get it. Styles: `styles/tokens.css` (palette Salbei, dark via `data-radio-theme`, `--accent-text` for text on tints), `styles/base.css` (frame, tools, dialog), `styles/home.css` (header, VFD radio, dial, RDS, heroes, presets, footer, toast, skeleton); every selector starts with `.radio-root` (the site-wide `.tag` and `.hero` would clash otherwise), animated properties are only transform, opacity, filter and background-position (the needle moves with `translateX` of a dial-wide wrapper). Layout: `.app` is the fixed frame and the only scroll container (low screens, and the footer row on phones below the fold, scroll bar hidden), `.page` is the POC layout (`min-height: 100%`, so the presets keep the POC height); on desktop the footer is a fixed row and `.page` reserves the same space above and below, so the content stays centred. Measured POC boxes hold without tolerance: mobile radio 14, 66, 362 x 169.9 and hero 176 x 146.1, desktop radio 94, 135.4, 1092 x 177 and hero 536 x 132. Components in `components/home/` (`HomeTop`, `HomeTools`, `HomeRadio`, `HomeHeroes`, `HomePresets`, `HomeFooter`, `HomeKeyDialog`, `HomeNotice` as fixed toast, `HomeStatus`), state in `useHomeRadio.ts` (needle, frequency derived from the needle, station, RDS with `max(9, length * 0.17)` s, signal), the needle sweep in `home/useTuneSweep.ts` (520 ms ease-in-out quadratic, token against double clicks, 0 ms under reduced motion). Loading and error are drawn as a skeleton (placeholder text of the real shape, same boxes, `aria-disabled` buttons); notice and error are fixed toasts; nothing in the flow is `v-if`. Icons are SVG components (`components/icons/`), no `v-html`. Texts: `locales/home.{de,en}.json` (namespace `radiohome`). The player is a separate chunk: `components/home/playerLoader.ts` resolves `player/PlayerOverlay.vue` with `import.meta.glob` (props `open`, `mode`, `index`, `autoplay`; emits `close`, `station`, `onair`), loaded on the first pointer contact; `RadioView` provides `FX_KEY` (noise burst on "Sendung starten", signal dip) and `SPEECH_KEY` (no-op). Deviations from the POC: the access key button is a 24 px icon at the right end of the preset label row (the tools row has no room on phones), the legal links (privacy, classic, mail) sit in the footer row, the frequency sits right-aligned in a fixed five-character slot with `MHz` directly next to it (POC gap, no jump of the unit between `87,5` and `100,9`; the two-digit value starts one character further right than in the POC), the active language button uses `--accent-lang` (78 percent accent on light, `--accent-text` on dark, AA), the brand has no subtitle (empty in the POC at first paint), `--accent-text`, a darker `.pri` and opaque hero subtitles for WCAG AA, `theme-color` equals the page background (`#f4f6f1`, `#131717`). Tests: `tests/unit/radioHome*.spec.ts`, `tests/e2e/radio-home.spec.ts` (geometry against `__poc__/geometry.json`, POC baselines at max 1 percent, stability over six viewports, sweep, scroll lock, axe).
- POC port, player (`frontend/src/radio/player/`, `stores/player.ts`, `styles/player.css`, namespace `radioplayer`, strand `radio-poc-player`): the store `radioPlayer` runs the core controller and exposes its state as refs (`open`, `mode`, `auto`, `seqIndex`, `shownIndex` = chapter on screen, `out`, `grain`, `signal`, `needle`, `flipYear`, `lastStation`) and the actions `begin(mode, index, auto)`, `tuneAndBegin(index, auto)` (needle sweep 520 ms, then open), `leave`, `showNext`, `showPrev`, `togglePlay`, `restart`, `dispatch`; the old manual members (`select`, `start`, `next`, `prev`, `stop`, `current`, `index`) stay until the integration strand removes the old components. `PlayerOverlay.vue` is a fixed `role=dialog` (`aria-modal`, name per mode, `aria-hidden` and `inert` while closed) with fixed zones: segments 14, head 64, body (the only flexible zone), caption (always three lines, `line-clamp`), progress 41 (rest line reserved), controls 88 (the AUTO/MANUAL tag has a fixed width, so the buttons never move). Hand-over: `.pbody.out` (opacity 0, blur 7 px, scale .99, .22 s), content swap after 230 ms, grain flash only in auto mode; with reduced motion neither blur nor grain. Input: tap right of 35 % forward and left back, hold 260 ms pauses, swipe horizontal over 60 px or 0.5 px/ms turns the page, swipe down over 120 px or 0.6 px/ms closes (the overlay follows the finger), Escape, arrow keys and Space while no `dialog[open]` exists, holding Next/Previous for 420 ms warps in the time travel (`useHoldButton`). Dialog behaviour: the siblings of the overlay (the home) are `inert` while open, focus moves to the close button after 400 ms and returns to the element that opened the player, one `aria-live` region carries the caption (the caption box is `aria-hidden`). Station views (`player/cv/`): role, stack, experience, education, languages and contact are built from the model by pure functions in `stationViews.ts` (experience: work with organisation and at least 6 months; education: with organisation, degrees of at least 12 months first; contact: public e-mail and `http(s)` links only). A taller body gets `.scrolls` (no scrollbar, so the content width does not change, plus `tabindex=0` and a region label). Hosts for the time travel: `#radio-pl-flip` (flip clock) and `#radio-pl-tlbox`. `useLazyPlayer.ts` exports `LazyPlayerOverlay` (dynamic import, own chunk) and `preloadPlayer`. Ports come from `provide`/`inject` (`FX_KEY`, `SPEECH_KEY`); without them the noise port is built from the sound store. Tests: `tests/unit/radioPlayer*.spec.ts`; `tests/e2e/radio-player*.spec.ts` run against the harness page `tests/e2e/harness/player.html` (stub home plus the real overlay, `/api/cv/` mocked, no backend).
- POC port, time travel (`frontend/src/radio/time/`, `player/modes/TimeMode.vue`, `styles/time.css`, namespaces `radiotime` and `radiomedia`, strand `radio-poc-timetravel`): flip clock (`TimeFlip`: four digits, a digit flips only when it changes, `.22 s ease-out`, off for reduced motion; the years come from `radioPlayer.flipYear`, rolling in at most 7 steps within 380 ms, warp one year per 60 ms after a 420 ms hold) and lanes (`TimeLanes`: three lanes with filter chips `aria-pressed`, bars and points of all episodes, decade labels, fixed height 3 rows + 22 px, row 32 px, 38 px from 820 px) are rendered into the player zones `#radio-pl-flip` and `#radio-pl-tlbox`. Because `PlayerOverlay` rebuilds `TimeMode` at every change of chapter (key), these parts are rendered once by `time/chrome.ts` (`render` with the app context, removed when the mode changes, the show is left for another mode or the overlay is unmounted), so the DOM and the pointer capture of a scrub survive. The bars box is the `role=slider` (`aria-valuemin/max/now` in years, `aria-valuetext` "Folge n von m: title, year"; arrows step, Home/End jump, Escape closes); the chips sit beside it, not inside. Store `radioTime`: lane filter (automaton of `core/filter.ts`: `FILTER_CHANGED` with the same chapter or the nearest in time, a lane without episodes is ignored, reset when the show is opened again or restarted, re-applied after a data change with `DATA_CHANGED`), visible episodes (derived from the playing sequence), the episode on screen (changes at the swap of the hand-over, not before; after a filter without new index the stage fades in by itself) and scrub (`SHOW` instant and quiet, `PICK_END` on release). Stage (`TimeStage`): chip, title, organisation, date range with duration (`Ohne Datum` for undated hobbies), summary and details as text (`- ` lines become a list, no `v-html`), two fixed media tiles (`TimeTile`, `aspect-ratio` 4:3, tile 2 3:4 from 820 px): tile 1 is the cover, tile 2 the first document, else the first gallery item, else a placeholder; without access key only the cover; only safe URLs; a failing image shows the notice in the same frame and calls `reloadForMedia` once; URLs stay in component state. Chip and PDF badge use a darkened tint in the light theme and dark text on the light tint in the dark theme (axe contrast). Deviations from the POC: tile 2 always has the document ratio, hobby placeholders instead of the locked view, caption always three lines (zone of the player). Tests: `tests/unit/radioTime{Logic,Overlay}.spec.ts`, `tests/e2e/radio-time.spec.ts` (harness page, geometry of the POC, 0 px at filter, scrub, warp and key steps, flip and warp timing, axe in light and dark, reduced motion, media).
- POC port, integration (strand `radio-poc-integrate`): the old manual radio is removed (`RadioDisplay`, `RadioStations`, `RadioStationPanel`, `RadioTimeline`, `RadioFlipClock`, `RadioEnd`, `RadioTools`, `RadioChapterMedia`, `RadioKeyDialog`, `RadioNotice`, `RadioFooter`, `styles/radio.css`, `warp.ts`, `stores/timeline.ts`, the namespaces `radiotimeline` and `radioshell`, the old members of `radioPlayer`, the old specs `radio.spec.ts`, `radio-timeline.spec.ts`, `radioView.spec.ts`; the pure logic `radio/timeline.ts` and `radio/media.ts` stay). `RadioView` is the only wiring point: it mounts the lazy `PlayerOverlay` on the first pointer contact (`ensurePlayer`), sweeps the home needle, then calls `radioPlayer.begin(mode, index, autoplay)`; the home display follows `radioPlayer.lastStation` and the ON AIR state; `FX_KEY` and `SPEECH_KEY` are provided there and picked up by the overlay. Chunks: the entry route (home, tokens, base, home CSS) is eager; the player overlay with stations and time travel is a separate chunk, requested on the first pointer contact and not while the page loads (`radio-a11y-perf.spec.ts`); the audio engine chunk (1.1 kB gzip) is imported on mount (the AudioContext waits for the first gesture) and counts against the budget. `check-bundle.mjs` finds the route chunk by its manifest name (it is a shared chunk because the lazy player imports from it), counts the startup chunks (`src/radio/audio/`) and lists the lazy chunks. Bundle at the end of the port: 131.4 kB gzip for `/` including the audio engine (budget 135.6 kB, unchanged), lazy radio chunks 15.6 kB gzip.
- Tests: `tests/unit/radio*.spec.ts` (vitest) and `tests/e2e/radio-*.spec.ts` (Playwright): `radio-home`, `radio-player`, `radio-time` (geometry and behaviour, partly on the player harness page), `radio-media` (real app, media tiles, one reload for failing images), `radio-layout-stability` (6 viewports x light/dark plus language, key and reduced-motion variants; every step of home, stations and time travel, 0 px, unrounded boxes, no page scroll, no scrollbar width jump), `radio-poc-visual` (geometry of the stable POC zones plus pixel comparison with the POC baselines, max 1 percent; masked in both images: caption box, rest line, player body and lane box, which are corrected on purpose, see `docs/concept/radio-poc-port.md`; helper `helpers/poc-compare.ts`, because Playwright masks only the actual image), `radio-a11y-perf` (axe light and dark for home, player, time travel and key dialog; keyboard path; 200 percent zoom; no lazy chunk at start; CLS, LCP). The media specs mock `GET /api/cv/` with `page.route`, so the seed needs no media.

## API types

The frontend types for the REST API are generated from the backend OpenAPI schema (drf-spectacular) so both sides cannot drift apart silently.

- `frontend/src/api/schema.json`: checked-in schema, written without a running server by `npm run gen:schema` (`manage.py spectacular --format openapi-json`, test settings).
- `frontend/src/api/generated.d.ts`: types from `openapi-typescript` (devDependency), written by `npm run gen:api`. Do not edit by hand.
- Drift check: `npm run check:api` regenerates both files and fails on `git diff`. CI runs it in the `e2e` job (uv and Node are available there). After a backend change to serializers or views run `npm run gen:schema && npm run gen:api` and commit both files. Both files are marked `merge=binary` in `.gitattributes`: when two branches change them, git reports a conflict instead of merging the text, and the fix is to regenerate them.
- Schema hygiene: every `APIView` carries `@extend_schema` (request/response, PDF answers as `application/pdf` binary, query parameters as `OpenApiParameter`), and `ENUM_NAME_OVERRIDES` in `SPECTACULAR_SETTINGS` names the chapter enums (`ChapterKindEnum`, `TimelineKindEnum`, `MediaKindEnum`, `PrecisionEnum`, `VisibilityEnum`). `backend/config/test_openapi_schema.py` runs `spectacular --fail-on-warn`, so new errors or warnings fail the suite. Schema conflicts between branches are resolved by regenerating, not by hand.
- The hand-written radio types (`radio/types.ts`) stay as they are. `tests/unit/apiTypes.spec.ts` proves at compile time (`vue-tsc`) that they are compatible with the generated `Chapter`, `ChapterMedia` and `ChapterTechnology`: same keys, hand-written assignable to generated, generated values fit the hand-written ones. Known, accepted widenings in the schema: `visibility` also lists `private`, `ChapterMedia.kind` is a plain `string`.
- The generated files are excluded from Prettier (`frontend/.prettierignore`).

## i18n

- `vue-i18n` provides translated UI strings via `$t("…")`.
- Domain content (titles, descriptions, role names) is bilingual at the **model level**: every translatable field has a `_de` sibling (e.g. `title` + `title_de`). The `pickLocalized(obj, "title", locale)` composable resolves the right variant client-side, falling back to the canonical EN when DE is empty.

## Authentication

Session-based, browser-native:

1. `POST /api/auth/login/` → Django sets `sessionid` (HttpOnly) and `csrftoken` (readable) cookies.
2. The client reads `csrftoken` from `document.cookie` and sets `X-CSRFToken` on all non-GET requests: `frontend/src/api/request.ts` (fetch, used by the start page for CV, session and login/logout) and the axios interceptor in `frontend/src/api/http.ts` (admin area only, so axios is not in the initial bundle).
3. `django-axes` locks an IP+user pair after 5 failed attempts (1-hour cooldown).
4. `LoginRateThrottle` adds a 5-req/min DRF throttle on the login endpoint.

## PDF generation

WeasyPrint renders **separate** stylesheets (`backend/templates/exports/cv_design/`: `base.css` plus one file per design) rather than reusing the web CSS - the print engine has different layout semantics. The CV is a fixed one-pager (A4, absolute positioning, signal bars for ratings, timeline with numbered and lettered stations); long texts are shortened in `cv_design.py`. Colours come from a palette (`:root` tokens). The pilots live in `design/pdf/`. Fonts (Inter + JetBrains Mono) are embedded via `@font-face` with absolute file paths so WeasyPrint can resolve them without a base URL.

Both export endpoints (`/api/cv/pdf/`, `/api/cv/certificates/pdf/`) are staff-only and
triggered from the **Export** card of the admin overview (EN/DE, uses the PDF defaults of the person; they are edited on the Design page). `GET /api/cv/pdf/options/` (staff-only) lists the palettes (name to tokens), the person's defaults and the published projects. The **Certificates PDF**
(`CertificatesPdfView`) bundles the documents attached to published work/education chapters
(`ChapterMedia` role `attachment`): a full-bleed cover, then a CI header page
per entry (role·company / degree·institution). Image attachments embed inline via `file://`
paths (`base_url = BASE_DIR`), i.e. converted to a page; WeasyPrint cannot embed external
PDF pages, so `document` attachments are rendered per-entry as header pages and then the
real PDF pages are appended right after, with everything concatenated by **`pypdf`**
(`_assemble_pdf`).

## Testing

| Layer | Tool | Purpose | Gate |
|---|---|---|---|
| Backend unit/integration | `pytest` + `pytest-django` + `factory-boy` | Models, serializers, views, management commands | **100% coverage on `apps/`** |
| Frontend unit | `vitest` | Stores, composables, API helpers | No coverage gate |
| End-to-end | `Playwright` + `@axe-core/playwright` | Smoke (home, theme, timeline, 404) + admin write flow + WCAG 2 A/AA accessibility | Serious/critical violations fail the build |

Playwright spawns a dedicated backend on port 8001 with `DATABASE_URL=sqlite:///db.e2e.sqlite3` and a frontend on port 3001. `tests/e2e/helpers/global-setup.ts` resets the DB, seeds it via the existing `load_cv_seed` management command, creates a superuser, and writes credentials to `tests/e2e/.auth.json` for the admin spec to read. The seed contains the chapters directly (no take-over step). `admin-chapters.spec.ts` drives the chapters admin against this backend (create work/hobby/project, edit, filters, visibility badge, client and server field errors, delete with confirmation, axe); it opens the page through the sidebar because a hard load of `/admin/*` redirects to `/login` before `auth.init()` has finished. **Throttle in e2e:** `playwright.config.ts` sets `THROTTLE_ANON_RATE`, `THROTTLE_USER_RATE` and `THROTTLE_LOGIN_RATE` for the e2e backend. `config.settings.base.throttle_rates(debug)` applies them only when `DEBUG` is true; production (`DEBUG` off) ignores them, defaults unchanged (tests in `apps/accounts/tests/test_throttle_rates.py`).

Admin deep links: `router.beforeEach` awaits `auth.init()` before checking `requiresAuth`. The store caches the init promise, so `main.ts` and the guard share one `/me` request. Anonymous visitors are sent to `/login?next=<path>` and return there after login. Covered by `tests/unit/authGuard.spec.ts` and `tests/e2e/admin-deeplink.spec.ts`.

CI: the `e2e` job runs `npm run --if-present test:perf` as its own step after Playwright. The step is skipped silently while the `test:perf` script is not on the branch (PR #96); once it is merged, the step runs and can be made strict by dropping `--if-present`.

Speed: pytest runs in parallel (`pytest-xdist`, `-n auto` in `addopts`; each worker gets its own test database, coverage is combined). Playwright fails a single test after 15 s instead of 30 s. In CI the jobs `backend`, `frontend`, `e2e` and `build` start at the same time; only `deploy` waits for all four.

## Quality gates

Radio performance and accessibility gates (frontend, `npm run test:perf`; not yet part of the CI pipeline):

| Gate | Where | Threshold |
|---|---|---|
| Bundle budget of the `/` entry | `frontend/scripts/check-bundle.mjs` (reads `dist/.vite/manifest.json`, `build.manifest` in `vite.config.ts`) | Initial JS + CSS gzip <= 135.6 kB (budget measured 117.9 kB on 2026-12-07, plus 15 %, not raised; 131.4 kB after the POC port, 115.5 kB on 2026-12-08 after moving axios out of the entry). Chunks the radio imports on mount (audio engine) are counted; the lazy player chunk is listed, not counted: the perf spec proves it is not requested at start. Also fails if HomeView, Admin, mermaid, katex, RichText or marked chunks are part of the entry. |
| axe (WCAG 2 A/AA) | `tests/e2e/radio-a11y-perf.spec.ts` | 0 serious/critical, light and dark, desktop and mobile 390 px; home, player, time travel, key dialog, 200 percent zoom |
| Keyboard | same spec | one h1, one main landmark, every Tab stop has a visible focus ring and is on screen |
| `prefers-reduced-motion` | same spec | no running CSS animations |
| CLS and LCP | same spec (PerformanceObserver) | CLS < 0.1, LCP < 2.5 s |

`npm run test:perf` builds, checks the bundle budget, then runs the spec against `vite preview` (port 4173) via `frontend/scripts/playwright.perf.config.ts`. `GET /api/cv/` is mocked with the Radio fixture, so no backend is needed. Measured (2026-12-07, local): CLS 0.026 desktop and 0.095 mobile, LCP about 0.13 to 0.15 s. The spec also runs under the default `npm run test:e2e` (dev server).

## Security

- Media: `/media/...` is served by `apps/cv/media_access.py`, not by `django.views.static.serve`. Public files (person photo, cover of a public chapter) go without a key; all other files need a signed URL (`?sig=`, only issued by the API when access is granted) or a staff session; the access key in the URL (`?key=`) is no longer accepted. Unknown or forbidden paths answer 404. `media_access.media_url` is the one place that builds file URLs for the API (chapters, experience, education, certificate, project media, photos; key files without access give null or an empty string). New uploads get a random name (`upload_to_random`, `uploads/YYYY/MM/<uuid4><ext>`, migration `0020_media_upload_names`). See `docs/concept/medienschutz.md` section 6.

| Concern | Mitigation |
|---|---|
| XSS | Vue auto-escapes; CSP via `django-csp` (strict in prod) |
| CSRF | Django middleware + DRF SessionAuthentication; `CSRF_TRUSTED_ORIGINS` set per environment |
| Brute-force login | `django-axes` (5 attempts, 1 h cooldown) + `LoginRateThrottle` (5/min) |
| Session theft | HttpOnly session cookie, Secure + SameSite=Lax in prod |
| Clickjacking | `X-Frame-Options: DENY` (Django) + Caddy header |
| Transport | HSTS (1 year, includeSubDomains, no preload) at Caddy + Django |
| Secrets in image | `.env` loaded at runtime only; never `COPY`-ed into a Docker layer |
| Postgres exposure | No port mapping in `docker-compose.prod.yml` |

## Radio audio track (U5)

Contract: `docs/concept/audio-contract.md`; code in `backend/apps/cv/audio/`.

- **Data**: `SpeechText` (per chapter, station, intro, outro and language) and `AudioClip`
  (cached MP3 by content hash), see [erd.md](erd.md). The state `generated` is derived: approved,
  not stale (chapter unchanged since approval) and a clip with the current hash exists.
- **Switches**: two independent admin switches, `Person.radio_audio_show_enabled` (station
  speech, "Start show") and `Person.radio_audio_timetravel_enabled` (chapter, intro and outro
  speech, "Time travel podcast"). Noise, burst and transition sound (FxPort) and the visitor's
  sound switch do not depend on them. The radio shows no transcript: speech is audio only.
- **Public payload**: `GET /api/cv/` and `/api/admin/cv/` carry `audio` (`null` while both
  switches are off; otherwise `show` and `timetravel` booleans, `stations` only with `show`,
  `chapters`, `intro`, `outro` only with `timetravel`, empty maps otherwise). Speech texts and
  the voice id never appear in it. Only `generated` texts in an enabled language appear;
  chapter clips follow `visible_chapters` (public plain URL, `key` signed with `?sig=` only with
  a valid key, `private` only in the admin). Built with two queries in
  `audio/access.py: audio_payload`.
- **Delivery**: `/media/audio/<hash>.mp3` goes through `serve_protected_media`; the level comes
  from `audio/access.py: clip_level` (orphan, not generated, switch of its part off or language off =
  `private`, i.e. staff only). Single byte ranges (`bytes=a-b`, `bytes=a-`, `bytes=-n`) answer
  `206` (`416` when the range starts at or after the end) with `Accept-Ranges: bytes` and
  `audio/mpeg`; an unsupported Range header (several ranges, other unit) is ignored (`200`).
  Chapter texts of another person never make a clip public.
- **Admin API** (staff only, unpaginated): `/api/admin/speech-texts/` (CRUD, `approve`,
  `unapprove`, `repetitions`), `/api/admin/audio/{settings,summary,plan,generate,clips,cleanup}/`.
- **Generation**: never automatic. `plan` lists approved texts without clip with characters,
  duration and cost and a signed token (15 min); `generate` needs that token, the API key and a
  voice id, and recomputes the plan (`409 plan_changed` if it differs). A missing key answers
  `409 no_api_key` (dry run). Equal hashes are generated once and reused from the cache; the
  hash covers text, voice, model, settings and output format. One run at a time (lock
  `Person.radio_audio_generating_since`, admin page and CLI; otherwise `409 busy`). An API
  request starts no further clip after 45 s and answers `remaining`, so it ends before the
  gunicorn timeout (120 s); the page asks for a new plan. The client (`audio/elevenlabs.py`)
  uses stdlib `urllib` only; tests patch `_urlopen`.
- **Django admin**: `SpeechText` status and approval fields are read-only, a changed text goes
  back to draft; `AudioClip` is read-only and bulk delete also removes the MP3 files.
- **Commands**: `speech_texts_export [--output]`, `speech_texts_import FILE [--dry-run]
  [--force]` (idempotent, atomic), `audio_generate [--kind] [--chapter-kind] [--lang] [--yes]`.
- **Admin page** `/admin/audio` (`views/admin/audio/`, nav entry after Legal, namespace
  `adminAudio`): cards Settings (switches "Start show" and "Time travel podcast", voice id, model,
  languages), Show (one text per station),
  Intro and outro, Chapters (stale or missing texts), Repetitions, Generate (plan, then confirm;
  the `409 no_api_key` dry run message is shown) and Clips (provenance, orphan flag, cleanup).
  Speech texts are saved with `useAutosave` (created on first input); one `HTMLAudioElement` per
  page, only on click. The chapter detail has a "Speech text" card (`ChapterSpeechCard.vue`); the
  overview shows the `stale` and `draft` counts from `summary`. Types in `api/admin/audio.ts` come
  from `components["schemas"]`. Each speech text field carries a hint that audio tags like
  `[pause]` are instructions for the voice, not read aloud; the repetition check strips them,
  characters and cost count them (billed).
- **Radio**: `radio/audio/clipSpeech.ts` implements `SpeechPort` with one lazily created audio
  element (`preload = "none"`, nothing before the first gesture, nothing with the sound switch
  off). The controller passes a `SpeechCue` to `say` (station, or episode with `intro` on the first
  episode after opening the time travel and after each filter change), the machine emits
  `speechOutro` at the end of an automatic time travel with speech, and `begin()`/`tuneAndBegin()`
  set `speech` from `active()`, so the auto advance waits for the clip only while one can play;
  while the player is open, a change of the sound switch, the `audio` block (key) or the language
  updates it (`SPEECH_ACTIVE_CHANGED`).
  Station cues speak only with `audio.show`, episodes, intro and outro only with
  `audio.timetravel` (`cueOn`); `active()` counts clips of switched-on parts only.
  The intro variant is the single active lane, else `all` (`introKeyOf`). The radio keeps its own
  `RadioAudio` type; `tests/unit/radioAudioSchema.spec.ts` checks that the generated payload type
  fits it.

| Environment variable | Default | Purpose |
|---|---|---|
| `ELEVENLABS_API_KEY` | unset | ElevenLabs key, read from the environment at call time only; never a setting, never logged. Unset or empty = dry run. In production it goes into `/srv/cvneu/.env`; `docker-compose.prod.yml` passes it (and the two price variables) to the backend. |
| `ELEVENLABS_PRICE_PER_1K_CHARS` | unset | Price per 1000 characters for the cost estimate of a plan (float). Unset or empty = no cost shown. |
| `ELEVENLABS_PRICE_CURRENCY` | `USD` | Currency of that price. |

## Deployment

Server operations (deploy, rollback, backup, restore) are in the private ops runbook (`docs/runbook.md` in the private repo `winSC1ENCE/infra`).

## Domain model

See [erd.md](erd.md) for the entity-relationship diagram and conventions.

### Chapter model (stage 1)

`Chapter` (kinds work, education, hobby, milestone, project) and `ChapterMedia` are the only source for work, education, milestones, projects and hobbies. Migration `0019_chapter_data` copied the old tables `Experience`, `Education`, `TimelineEntry`, `Project` and the hobbies from `apps/exports/cv_extras.toml` into chapters; migration `0030_drop_legacy_tables` (story #174) carried `Certificate.experience`/`education` over to `Certificate.chapter` (only where no chapter was set), then dropped the four tables and `Chapter.legacy_model`/`legacy_id`. The take-over code of 0019 and 0021 is kept frozen in `apps/cv/migrations/_legacy_chapters.py` so an empty database still migrates from zero. The reverse of 0030 recreates empty tables only: **dump the live database before deploying it**. `GET /api/cv/` and `GET /api/admin/cv/` return `chapters` (`apps/cv/chapters_api.py`, contract `docs/concept/api-chapters.md`) and `certificates` (with `chapter`); `experiences`, `educations`, `projects`, `timeline_entries` and the endpoints `/api/experiences/`, `/api/educations/`, `/api/projects/`, `/api/timeline/` no longer exist. `load_cv_seed` reads `chapters` (with optional `key` for certificate links via `chapter_key`) from `fixtures/seed.json`. Visibility is decided in one place, `visible_chapters`: `public` always, `key` only with a valid access key, `private` only on `/api/admin/cv/`, unpublished never. Media: `cover` follows the chapter, `attachment` and `gallery` have `url` null without a key. Technologies and media are prefetched (constant query count). There is no separate chapter list endpoint.
