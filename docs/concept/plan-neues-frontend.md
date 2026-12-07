# Plan: PDF abschliessen, Datenmodell Stufe 1, neues Frontend

Stand 2026-12-07, Entscheid 17 in `antworten.md`. Der Plan entstand aus drei unabhaengigen Entwuerfen (MVP-zuerst, Daten-zuerst, Nutzer-zuerst) und einer Synthese. Abweichungen nach Rueckmeldung von Nicolas:

- Es wird nichts gekuerzt, Termin heute Abend. Reihenfolge der Schritte bleibt, die Schritte 10 bis 13 duerfen mit Platzhalter-Design starten.
- Projekte (Code, Holzwerk) werden Kapitel mit Art `project` und Sichtbarkeit `key`. Schritt 5 (Datenmigration) und Schritt 8 (PDF) beruecksichtigen das; die Admin-Ansicht in Schritt 7 bekommt den Untertyp und die Repo-URL.
- Zeugnisse, Projekte und alle Fotos ausser dem Hauptfoto sind `key` (Zugangsschluessel).
- Zusaetzliche Stories: Go-Live cvneu, Barrierefreiheits-Audit, Alt-Tabellen und alten Stack abbauen.

## Bewertung der drei Plaene

Alle drei sind sich einig: PDF zuerst, Modell Stufe 1, dann Radio stumm (Manuell), Audio spaeter. Unterschiede liegen im Schnitt und in der Absicherung.

- **mvp**: Schlank, Vertrag/Entscheide als eigener Doku-PR, Chapter-Schema und Datenmigration getrennt (gut fuer Umkehrbarkeit), Admin plus PDF in EINEM grossen PR (L, riskant). Frontend-Foundation, Home, Zeitreise, e2e getrennt. Gut: Abbruchkriterium Scope "Manuell stumm".
- **daten**: Chapter-Schema plus Admin-Felder in einem PR (L), PDF-Umstellung separat nach API. Gut: Idempotenz-Test, Query-Count-Test, Hobby-Seed, Palette-Tokens fuers Web, Filigran-Timeline (#49) als eigener kleiner PR.
- **nutzer**: Beste Absicherung (Schutztest je Kanal, Snapshot der alten API-Form, Kontrast-Check Tokens, Tastatur-Alternative zum Langdruck-Warp, 200 % Zoom, Release-Doku). Aber 13 Schritte, Admin vor PDF-Umstellung: richtig, denn Admin muss Wahrheitsquelle werden, bevor PDF/Frontend darauf lesen.

Gewaehlt: Struktur von mvp (kleine, umkehrbare PRs), Admin-Minimal getrennt von PDF-Umstellung (nutzer/daten), Absicherung und Tests aus nutzer, Hobby-Seed/Idempotenz/Timeline-PR aus daten.

## Kernentscheide (in Schritt 1 als Entscheid 17 festhalten)

- Reihenfolge: PDF fertig, Modell, Frontend, Admin-Optik spaeter.
- #50/#48 von #38 entkoppeln: im bestehenden Admin bauen, Issue-Koepfe anpassen.
- Kein Dual-Write: Chapter wird Wahrheitsquelle, sobald Admin-Chapter live ist; alte Admin-Formulare dann read-only.
- Sichtbarkeitsfilter nur an EINER Stelle (QuerySet-Methode), Schutztest je Kanal (Web anonym, Web mit Key, Admin, PDF).
- Vorschlaege fuer offene Vertragsfragen (Nicolas bestaetigt): key-Kapitel ohne Key weglassen (Titel kann selbst sensibel sein), Medien-URL ohne Key leer; Hobby Standard public; start nullable nur bei hobby; end bei precision=year als 31.12. speichern (Sortierung/PDF-Zeitachse); Milestone-Untertyp als Feld `subtype` (award/transition/other) erhalten; Audio nicht in der Bewerbung.
- Radio als eigenes Layout ohne Theme-Kopplung, Palette als CSS-Variablen (Standard Aqua Rosa, Namespace ohne Kollision mit data-theme).

## Schritte

1. **Entscheide dokumentieren** | docs/decision-17-reihenfolge | S | Story #35/#36 (Doku), #50 Text bereinigen (D streichen) | Doku-Review Nicolas, kein Em/En-Dash, Board nachfuehren.
2. **PDF: Standard pro Person und Vorschau** | feature/pdf-default-preview (Stand von feature/admin-pdf-choice pruefen) | M | #50 | pytest 100 % Cov, mypy strict, ruff, black, bandit, vue-tsc, eslint, prettier, vitest; Sichtpruefung.
3. **PDF: Palette (Tokens, Standard Aqua Rosa) und Palette x Design** | feature/pdf-palette | M | #48, Rest #50 | Golden-Vergleich Standardpalette identisch, Kontrast WCAG AA der Tokens, Matrix-Test.
4. **Chapter-Schema 0017** | feature/chapter-model | M | #35 | Chapter (kind, title/_de, short_title/_de, organisation, location, start/end plus precision, summary/details je _de, visibility, subtype, technologies, order, is_published, legacy_model/legacy_id), ChapterMedia (role cover/attachment/gallery), Certificate.chapter nullable; makemigrations --check, Constraint-Tests, 100 % Cov.
5. **Datenmigration 0018 umkehrbar plus Hobby-Seed** | feature/chapter-data-migration | M | #35 | Experience->work (month), Education->education (year), Timeline->milestone (day), Zertifikate verknuepfen, Hobbys aus cv_extras.toml, short_title aus toml; Forward/Reverse/Idempotenz-Test auf Seed, 100 % Cov inkl. reverse_code. Alte Tabellen bleiben.
6. **API: chapters additiv, zentrale Sichtbarkeit** | feature/chapters-api | M | #36 | test_sensitive erweitert (private nie, key nur mit Key, kein Leck ueber Legacy-Listen), Snapshot-Test alte API-Form, Query-Count-Test, OpenAPI aktualisiert.
7. **Admin minimal: Chapter-CRUD im bestehenden Layout** | feature/admin-chapter-minimal | M | #37 (reduziert), Optik spaeter #38-#40 | Eine Chapter-View (kind, Zeitraum plus precision, visibility, short_title, Medien, Hobby), alte Experience/Education/Timeline-Views read-only, Certificates mit chapter-FK; vue-tsc, eslint, vitest, admin.spec angepasst.
8. **PDF auf Chapter umstellen** | feature/pdf-from-chapters | M | #35 | kind-Filter, public/key-Filter, year-Regel (Start Jahresbeginn, Ende Jahresende), short_title mit toml-Fallback, nur role=attachment im Zeugnisbuendel, Hobbys erst jetzt; Golden-Vergleich vor/nach identisch, Schutztest PDF-Kanal, Prefetch-Test.
9. **Frontend-Fundament** | feature/radio-foundation | M | #41 (Teil) | Typen aus /api/schema/ generieren plus Drift-Check in CI, Chapter-Store mit kind-Mapping zu Bahnen, dateFormat mit precision und "bis heute", Palette-Tokens, i18n-Keys, eigene Route (alte HomeView bleibt Fallback), Titel "CV Radio bynico.ch" und OG-Tags; vitest, vue-tsc, eslint max-warnings 0.
10. **Radio-Startseite und Player (Manuell, stumm)** | feature/radio-home | L | #41 | Display, 6 Stationen, Hero-Buttons, Player-Store strict TS, Key-Dialog, DE/EN, Hell/Dunkel, mobile-first ohne Scroll im Scroll, reduced-motion; sichtbarer Text statt Audio; Playwright Desktop plus Mobile, axe, Tastatur/Fokusfalle.
11. **Zeitreise Podcast** | feature/radio-timetravel | L | #42 | Bahnen, Filter, Flip-Uhr (Tastatur-Alternative zum Langdruck, kein Warp bei reduced-motion), Platzhalter aus ChapterMedia, Ende-Screen, aria-live; vitest Bahnen/Filter bei gemischter Genauigkeit, Test mit key/private gegen echte API.
12. **Filigrane Timeline** | feature/radio-timeline-lines | S | #49 | Feine Linien, Stationspunkte; vitest, e2e.
13. **Playwright, A11y, Seed** | feature/radio-e2e-a11y | M | #43 | home.spec neu (Manuell, Pause, Filter, Key-Dialog), Mobile-Projekt, axe auf Radio, Chapter-Seed inkl. key/private; serious/critical = 0.
14. **Altlast, Doku, Freigabe** | chore/radio-default-route, docs/release-radio | M | #41-#43, O4, neu: [U4-5] Go-Live cvneu | / zeigt Radio, HomeView und Funny-Themes nach O4-Entscheid entfernen, obsolete Specs loeschen, Doku (architecture, erd, deployment) aktuell, Content-Review mit Nicolas, DB-Dump und Rollback-Probe (#27 abschliessen), /pre-pr, dann Release-PR develop nach main nur mit ausdruecklicher Freigabe; noindex per curl pruefen (X-Robots-Tag im infra cv.caddy).

Ein PR pro Schritt nach develop. Merge strikt nacheinander (2, 3 vor 4, wegen cv_design.build/_cert_entries). Schritte 9 darf nach 6 parallel zu 7/8 laufen.

## Neue Stories (Titel-Praefix fuers Board)

- [U4-5] Go-Live cvneu: Content-Review, noindex-Kriterium, ALLOWED_HOSTS/CORS/CSRF, Access-Key-Link-Flow.
- [U4-6] A11y/Lighthouse-Audit (axe/Lighthouse in Pipeline pruefen).
- [U1-4] Alt-Tabellen entfernen (spaeterer PR, nach Abnahme).
- Optional: Datenschutz/Impressum mycv, 404/500-Seiten.

## Board-Status heute

- #50 (Rest) und #48: In Progress, Blocker #38 aufgehoben (nach Bestaetigung).
- #35, #36: Todo (naechste nach PDF), #41-#43, #49: Todo (Kette haengt an #36), #37: Todo reduziert, #38-#40 und U5 (#44-#46): Backlog/spaeter.
- Project 3 parallel nachfuehren (board_sync.py nur nach Bestaetigung, Netzwerk).

## Hauptrisiken

Datenleck ueber Legacy-Listen/PDF/Medien (zentraler Filter plus Test je Kanal); zwei Wahrheitsquellen zwischen Schritt 5 und 7 (Alt-Admin sofort read-only); Precision-Fehler im PDF (Golden-Vergleich); Port des Pilots nach strict TS (Scope hart auf Manuell stumm); Funny-Themes kollidieren mit data-theme (eigenes Layout); Prod-Daten (Dump, alte Tabellen als Rueckfall).
