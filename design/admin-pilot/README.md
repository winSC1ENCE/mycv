# Admin pilot (U3-1, #37)

Status: the pilot is now implemented in the Vue app (`frontend/src/views/admin/`, contract and status in [`docs/concept/admin-umbau.md`](../../docs/concept/admin-umbau.md)). This folder stays as the visual reference.

Clickable prototype of the new admin (static HTML, CSS, vanilla JS, no build step). Not deployed and not part of the Vue app. Data are placeholders and stay in the browser (`localStorage`); "Pilot zuruecksetzen" on the overview restores them.

Open `index.html` in a browser (file or any static server). Look and tokens follow the radio (`frontend/src/radio/styles/tokens.css`, palette "Salbei"), light and dark.

## Screens

- **Uebersicht**: open items (missing translations, empty radio stack), counts, quick actions.
- **Kapitel**: list as cards with lane colour, search, lane filter, badges (visibility, "EN fehlt", PDF), drag handle to reorder (mouse, touch, Alt+Arrow), duplicate (copy starts private).
- **Kapitel-Detail**: lane chips, organisation, period (month), DE and EN side by side (one at a time with a switch on mobile), missing fields highlighted with the other language as template, visibility as a segmented control, "Im PDF zeigen", media placeholder.
- **Stack** (#158): one row per technology, level 1-5 by tapping the bars, "Radio" switch, search that doubles as "add", reorder, languages with CEFR, live preview of the radio station, warning when nothing is in the radio.
- **Person**: name and contact, texts DE/EN (title, tagline, summary, radio text), photos, links (former Social Links), personal data for the PDF only, PDF defaults.
- **Bewerbungen**: one bundle per application (former Readmes, Letters and the access key): company (required), reference, status, access link, cover letter and README DE/EN with character count, PDF export with chapter selection.
- **Zertifikate** (inside Kapitel-Detail, no own page): expandable rows with name DE/EN, issuer, date, file, technologies, drag to reorder, hint where the certificate appears in the radio. Certificates without a chapter are listed once on the overview for assignment.
- **Design**: palette picker for radio and web (12 palettes from `backend/apps/exports/palettes.toml`) with live preview; PDF defaults (format as the backend allows it, palette same as radio or own).
- **Rechtliches**: imprint and privacy texts DE/EN (#176).
- **Zugangslinks**: create with a required label and validity (7/30/90 days), copy link, enable/disable.

## Interaction rules shown

- Autosave everywhere: no save button, the status pill ("Speichert ...", "Gespeichert 16:10") is always visible.
- Destructive or bulk actions show a toast with "Rueckgaengig" instead of a confirm dialog.
- Mobile from 360 px: menu button, one column, targets at least 44 px, no hover-only controls.

Mapping of every current admin view to the new structure and the open decisions: [INVENTAR.md](INVENTAR.md).

## Open for feedback

See issue #37. After acceptance the patterns move into U3-2 (#38).
