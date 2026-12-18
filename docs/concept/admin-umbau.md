# Admin-Umbau U3: Vertrag fuer die Umsetzung

Stand 2026-12-18 (umgesetzt, siehe Abschnitt "Stand" am Ende). Grundlage: klickbarer Pilot `design/admin-pilot/` (Muster fuer Look, Bedienung
und Texte), Inventar und Entscheide `design/admin-pilot/INVENTAR.md` (E1-E6), Stories #37-#40,
#48, #50, #158, #176. Ziel: alles, was der heutige Admin kann, kommt mit (im Radio-Look),
Unnoetiges faellt weg, Praktisches kommt dazu.

## Grundmuster (#38)

- Look wie das Radio: Tokens aus `frontend/src/radio/styles/tokens.css`, hell/dunkel per
  Umschalter, responsive ab 360 px, Touch-Ziele mind. 44 px, keine Hover-Abhaengigkeit.
- Navigation: Seitenleiste (Desktop), Menue-Knopf mit Schublade (Handy). Eintraege:
  Uebersicht, Kapitel, Stack, Person, Design, Bewerbungen, Medien, Rechtliches, Zugangslinks.
- Autosave: jede Aenderung speichert nach 700 ms Ruhe; Status-Pille "Speichert ... /
  Gespeichert HH:MM / Fehler" oben rechts. Optimistic Locking (`concurrency.py`) beachten:
  bei 409/412 Fehlerzustand mit "Neu laden".
- Loeschen und Massenaktionen ohne Bestaetigungsdialog, dafuer Toast mit "Rueckgaengig"
  (stellt den Datensatz per API wieder her bzw. legt ihn neu an).
- DE/EN: auf Desktop nebeneinander, auf dem Handy Umschalter Deutsch/English; fehlende
  Sprache markiert ("EN fehlt").
- Listen als Karten/Zeilen mit Bahnfarbe, Sortieren per Ziehen (Griff, auch Tastatur).

## Seiten und Routen

| Route | Seite | Ersetzt |
|---|---|---|
| `/admin` | Uebersicht: offene Punkte, Inhalt, Export, Zertifikate ohne Kapitel | Dashboard |
| `/admin/kapitel`, `/admin/kapitel/:id` | Kapitel-Liste/Detail inkl. Zertifikate (E6), Datum mit Genauigkeit (E4), nur Sichtbarkeit (E2), Slug automatisch (E3), Medien zuordnen | Kapitel, Zertifikate |
| `/admin/stack` | Technologien (Name, Kategorie, Stufe 1-5, im Radio, Sortieren, Loeschen), Sprachen (DE/EN, CEFR), Radio-Vorschau | Technologien, Skills (E1) |
| `/admin/person` | Name und Kontakt, Texte DE/EN, Fotos, Links, Persoenliches (nur PDF) | Person, Social Links |
| `/admin/design` | Farbpalette Radio und Web mit Vorschau, PDF-Standards (Format, Palette "Wie Radio"/eigene) | Teile Dashboard/Person |
| `/admin/bewerbungen`, `/admin/bewerbungen/:id` | Bewerbung = README + Motivationsschreiben + Zugangslink + PDF-Export | Readmes, Letters |
| `/admin/medien` | Medienbibliothek (#40): alle Medien, Details (Alt-Text, Lizenz, Urheber, Fokuspunkt, Zuschnitt), Verwendung | - |
| `/admin/rechtliches` | Impressum DE/EN, Datenschutz-Abschnitte (#176) | - |
| `/admin/zugangslinks` | Zugangslinks: Pflichtfeld "Fuer wen?", Dauer, kopieren, sperren, loeschen (erst gesperrt/abgelaufen) | Access Keys |

Alte Routen (`/admin/dashboard`, `/admin/person`, `/admin/skills`, `/admin/certificates`,
`/admin/technologies`, `/admin/social-links`, `/admin/access-keys`, `/admin/readmes`,
`/admin/letters`, `/admin/chapters...`) leiten auf die neue Seite um.

## Backend-Vertrag

1. **Technology** (E1, #158): neues Feld `level` (1-5, Default 3). Migration: hoechste Stufe
   der verknuepften Skills. `category` bleibt (Freitext). `slug` automatisch aus `name`
   (read-only in der API).
2. **Language** (neu): `name` (EN), `name_de`, `code` (2-3 Buchstaben, z. B. DE), `cefr`
   (A1-C2), `order`. CRUD `/api/languages/`. Datenmigration aus der Skill-Kategorie
   "languages" (Abbildung Stufe->CEFR wie `frontend/src/radio/core/profile.ts`).
3. **Oeffentliches CV-Payload** (`/api/cv/...`, das das Radio liest): neue Felder `stack`
   (Technologien mit `show_in_radio`, sortiert: `name`, `level`, `category`) und `languages`
   (`code`, `name`, `name_de`, `cefr`), sowie `palette` (Tokens der Radio-Palette: `name`,
   `accent`, `work`, `school`, `life`, `bg`, `surface`, `ink`, `muted`). `skill_categories`
   bleibt vorerst fuer Altkunden, das Radio nutzt es nicht mehr.
4. **PDF** (E1): Skill-Gruppen aus Technologien (Gruppe = `category`, leer = "Weitere"),
   Sprachen aus `Language`. Skill/SkillCategory bleiben in der DB (nicht loeschen), werden aber
   weder im Admin noch im PDF/Radio verwendet.
5. **Chapter** (E2, E3): Datenmigration `is_published=False` -> `visibility=private`,
   danach `is_published=True`. Admin-API liefert/akzeptiert `is_published` fuer Kapitel nicht
   mehr; oeffentliche Filter nur noch ueber `visibility`. `slug` read-only, automatisch.
6. **Certificate** (E6): API verlangt `chapter` bei Neuanlage und Aenderung (DB bleibt
   nullable fuer den Altbestand). Liste filterbar `?chapter=<id>` und `?orphans=1`.
   Reihenfolge per `order` innerhalb des Kapitels; das Radio nimmt das erste mit Datei.
7. **Person** (#48, #50): neues Feld `radio_palette` (Name aus `palettes.toml`, Default
   "Salbei", Entscheid Nicolas 2026-12-18, zuerst Aqua Rosa, dann zurueck auf Salbei). `pdf_palette` leer = wie `radio_palette`.
8. **PrivacySection** (#176, neu): `key` (slug), `title`, `title_de`, `body`, `body_de`
   (Laengenlimit 4000), `order`, `is_visible`. CRUD `/api/admin/privacy-sections/`, oeffentlich
   `/api/privacy-sections/` (nur sichtbare, sortiert). Datenmigration aus
   `frontend/src/radio/locales/privacy.{de,en}.json`. Dynamische Teile (Bildnachweise,
   Impressum) bleiben automatisch.
9. **MediaAsset** (#40): Admin-Serializer liefert `usage` (Liste `{type: chapter|certificate|
   person, id, label}`), Liste filterbar `?kind=` und `?unused=1`.
10. **AccessKey**: Loeschen nur, wenn `is_active=False` oder abgelaufen (sonst 409).
    `label` Pflicht.
11. Nach Aenderungen: `npm run gen:schema && npm run gen:api` (Frontend), Backend 100 %
    Coverage, `ruff`, `black`, `mypy`, `bandit` gruen, `docs/erd.md` und
    `docs/architecture.md` nachfuehren.

## Stand

Umgesetzt auf dem Branch `feature/admin-rebuild`: alle Seiten und Routen der Tabelle (inkl. Weiterleitungen der alten Pfade), Backend-Vertrag Punkte 1-11 samt Migrationen 0031 bis 0035.

Abweichungen und Ergaenzungen gegenueber dem Vertrag:

- Bewerbungen haben einen Status (`Readme.status`: Entwurf, Gesendet, Gespraech, Erledigt; Migration 0035). Er steht in Liste (Filter, Badge) und Detail; die Uebersicht zaehlt "Bewerbung ohne Schreiben" nur fuer nicht erledigte.
- `/api/cv/pdf/options/` liefert die Paletten als Map Name -> Tokens; die Design-Seite laedt sie von dort. Die Palette der Person wird in `AdminLayout` beim Start auf jede Admin-Seite angewandt.
- Medien: `DELETE` gibt 409 bei Verwendung, zusaetzlich `?search=`; Verwendungseintraege von Zertifikaten tragen `chapter_id`.
- Der Chapter-Admin liefert alle Zertifikate (auch unveroeffentlichte) fuer korrekte Listen-Badges.
- Aufgeraeumt: alte Admin-Views, `admin.*`-Texte der globalen Locale-Dateien, `admin-shared.css`, Generic-CRUD-Clients in `api/admin.ts`.
