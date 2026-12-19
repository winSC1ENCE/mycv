# Entity-Relationship Diagram

The CV domain has one root entity (`Person`) with several owned collections and the lookup tables `Technology`, `SkillCategory`, `Language` and `PrivacySection` (the latter two since the admin rebuild U3, migrations 0031 to 0034, see `docs/concept/admin-umbau.md`). Work, education, milestones, projects and hobbies are all `Chapter` rows (see "Zielmodell Kapitel" below); the former tables `Experience`, `Education`, `TimelineEntry` and `Project` were dropped by migration `0030_drop_legacy_tables` (story #174).

```mermaid
erDiagram
    Person ||--o{ Chapter         : has
    Person ||--o{ Certificate     : holds
    Person ||--o{ SocialLink      : has
    Person  }o--o| MediaAsset     : "photo (FK, nullable)"

    Chapter     }o--o{ Technology : "uses (M2M)"
    Chapter     ||--o{ ChapterMedia : "shows"
    ChapterMedia }o--|| MediaAsset  : "points to"
    Certificate }o--o| Chapter      : "belongs to"

    Skill       }o--|| SkillCategory : "in"
    Skill       }o--o{ Technology    : "implies (M2M)"
    Certificate ||--o| MediaAsset    : "attaches"
    Person      ||--o{ AccessKey     : "issues"
    Person      ||--o{ Readme        : "applications"
    Readme      }o--o| AccessKey     : "link (SET NULL)"
    Chapter     ||--o{ SpeechText    : "spoken as (CASCADE)"
    SpeechText  |o--o{ AudioClip     : "generated (SET NULL)"

    Person {
        string slug PK
        string first_name
        string last_name
        string title
        string title_de
        string email
        string phone
        string address
        string zivilstand
        date date_of_birth
        string location
        string summary
        string summary_de
        string radio_palette "name from palettes.toml, default Aqua Rosa"
        string pdf_palette "empty = same as radio_palette"
    }

    Certificate {
        int id PK
        string person FK
        int chapter FK "required in the API, nullable in the database (legacy)"
        string name
        string name_de
        string issuer
        date issue_date
        string description
        string description_de
        int media FK
    }

    Chapter {
        int id PK
        string person FK
        string kind "work, education, hobby, milestone, project"
        string slug "automatic from the title, read-only in the API"
        string visibility "public, key, private (no is_published in the API)"
        string title
        date start
        date end
    }

    ChapterMedia {
        int id PK
        int chapter FK
        int media FK
        string role
    }

    Technology {
        string slug PK
        string name
        string category
        int level "1-5, default 3 (since 0031)"
        bool show_in_radio
    }

    Readme {
        int id PK
        string name "company"
        string status "draft, sent, interview, closed (0035, default draft)"
        string version
        string letter_reference
        text content
        text content_de
        text letter_content
        text letter_content_de
        int access_key FK
        bool is_published
    }

    Language {
        int id PK
        string name "English"
        string name_de
        string code "2-3 letters"
        string cefr "A1-C2"
        int order
    }

    PrivacySection {
        int id PK
        string key UK
        string title
        string title_de
        string body "max 4000"
        string body_de
        int order
        bool is_visible
    }

    AccessKey {
        int id PK
        string person FK
        string token UK
        string label
        datetime expires_at
        bool is_active
        datetime created_at
    }

    SkillCategory {
        string slug PK
        string name
    }

    Skill {
        int id PK
        string category FK
        string name
        int level
    }

    SocialLink {
        int id PK
        string person FK
        string platform
        string url
    }

    MediaAsset {
        int id PK
        string file
        string alt_text
        string kind
    }
```

## Admin rebuild U3 (2026-12-18)

- `Technology.level` (1-5): replaces the skill level; migration 0031 sets it to the highest level of the linked skills. `Technology.slug` is generated from `name` (unique, not client-writable).
- `Language`: migrated from the skill category "languages" (0031, level to CEFR as in `radio/core/profile.ts`). `Skill` and `SkillCategory` stay in the database but are no longer used by admin, PDF or radio.
- `Person.radio_palette` (0032, default "Salbei"); an empty `pdf_palette` resolves to `radio_palette` (`cv_design.pdf_palette_name`).
- `Chapter`: 0033 turns `is_published=False` into `visibility=private`, then sets `is_published=True`; the API no longer has `is_published` for chapters and public filters use `visibility` only. 0033 also fills empty slugs; `save()` now generates the slug for every kind.
- `Readme.status` (0035): progress of an application (`draft` default, `sent`, `interview`, `closed`), indexed; no data migration needed, existing rows become `draft`.
- `PrivacySection` (0034): seeded from the radio privacy texts (frozen copy in the migration); imprint and image credits stay dynamic.

## Audio U5 (2026-12-19)

Contract: `docs/concept/audio-contract.md`. Migrations `0037_audio` (schema),
`0038_privacy_audio` (data) and `0039_audio_generate_lock` (schema).

- `Person`: `radio_audio_show_enabled` (station speech, "Start show") and
  `radio_audio_timetravel_enabled` (chapter, intro and outro speech, "Time travel podcast"), both
  default off and independent; `radio_voice_id` (ElevenLabs library voice id, letters and
  digits), `radio_audio_model` (default `eleven_v3`, needed for audio tags),
  `radio_audio_langs` (JSON list, subset of `["de", "en"]`, de before en),
  `radio_audio_generating_since` (0039, not editable: lock of the clip generation, null when
  free, stale after 180 s).
- `SpeechText`: what the radio speaks. `kind` chapter, station, intro or outro; `chapter` set
  exactly for chapter texts (`CASCADE`), otherwise `key` names the station, intro filter or
  `all` for the outro; `lang` de/en; `text` (max 2000); stored `status` draft/approved with
  `approved_at` and `approved_source_hash` (hash of the chapter fields at approval).
  Conditional unique constraints: (`chapter`, `lang`) for chapter texts, (`kind`, `key`,
  `lang`) for the others. The visible state (draft, approved, generated, stale) is derived in
  `apps/cv/audio/state.py`, not stored.
- `AudioClip`: one generated MP3 per `text_hash` (unique; SHA-256 of text, voice, model,
  voice settings and output format) with its provenance (text, lang, voice, model, settings, characters). File
  `audio/<text_hash>.mp3`; deleting the row deletes the file. `speech_text` is `SET_NULL`, so a
  clip of a deleted text stays cached as an orphan until the admin cleans up.
- `PrivacySection(key="audio")` (0038): shown publicly only while audio is on.

## Conventions

| Convention | Rule | Reason |
|---|---|---|
| Foreign keys | `on_delete=PROTECT` | Prevent accidental cascading wipes; an admin must explicitly clear children before deleting a parent. |
| Mixin | `Orderable` ABC supplies `order`, `is_published`, `created_at`, `updated_at`; `Meta.ordering = ["order", "id"]` | One place to change publication and ordering semantics. |
| Bilingual fields | `field` (EN, canonical) + `field_de` (DE, optional) | Avoids the migration friction of `django-modeltranslation`; frontend picks via `pickLocalized()`. |
| Indexed lookups | `slug` columns indexed + unique on `Person`, `Technology`, `SkillCategory` (`Chapter.slug` unique per person) | URL-friendly identifiers stable across migrations. |
| Date ordering | `Chapter.Meta.ordering = ["order", "-start"]` | Admin order first, then newest. |

## Why the `Person` root

This is a single-person CV. The data model is deliberately Person-rooted rather than multi-tenant: every owned collection has a FK to `Person`. The single-row constraint is enforced by convention (the seed command creates exactly one) rather than by schema - leaves the door open for multi-CV instances later.

## Migration churn warning

The `Orderable` mixin + bilingual field pattern means every schema migration touches many rows. Migrations are designed to be additive: prefer adding nullable columns over reshaping existing ones. Look at the existing chain in `backend/apps/cv/migrations/` for the established pattern (initial → AccessKey + sensitive person fields → Technology icon removal → Experience media FK, later the chapter tables and the removal of the old ones in 0030).

## Zielmodell Kapitel (Entwurf, wartet auf Abnahme, Story #34)

Entwurf zu O2 in `docs/concept/antworten.md`. Das Kapitel ist die gemeinsame Quelle fuer Web, PDF und Audio. Die frueheren Quellen `Experience`, `Education`, `TimelineEntry` und `Project` sind seit Migration 0030 (#174) entfernt; Hobbys sind Kapitel (`kind=hobby`).

```mermaid
erDiagram
    Person ||--o{ Chapter            : "hat"
    Person ||--o{ ApplicationProfile : "hat"
    Chapter ||--o{ SpokenText        : "wird gesprochen als"
    Chapter ||--o{ ChapterMedia      : "zeigt"
    ChapterMedia }o--|| MediaAsset   : "verweist auf"
    Chapter }o--o{ Technology        : "nutzt (M2M)"
    Chapter ||--o{ Certificate       : "belegt durch"

    ApplicationProfile ||--o{ ProfileChapter : "waehlt"
    ProfileChapter }o--|| Chapter            : "verweist auf"
    ApplicationProfile ||--o{ ProfileSkill   : "waehlt"
    ProfileSkill }o--|| Skill                : "verweist auf"
    ApplicationProfile }o--o| AccessKey      : "Link mit Schluessel"

    Chapter {
        int id PK
        string person FK
        string kind "work, education, hobby, milestone, project"
        string subtype "award, transition, other, code, woodwork"
        string url "Projekt, optional"
        string repo_url "Projekt, optional"
        bool show_in_pdf "Projekt im PDF waehlbar"
        string slug "eindeutig je Person, leer erlaubt; Projekte: aus Titel erzeugt"
        string title
        string title_de
        string organisation "Firma oder Institution, leer bei Hobby"
        string location
        date start
        string start_precision "year, month, day"
        date end "leer = laufend"
        string end_precision
        string summary "Kurztext"
        string summary_de
        string details "Langtext"
        string details_de
        string visibility "public, key, private"
        bool is_published
        int order
    }

    SpokenText {
        int id PK
        int chapter FK
        string lang "de, en"
        string text
        string voice
        string text_hash "Cache-Schluessel Audio"
        int audio FK "MediaAsset, leer bis erzeugt"
    }

    ChapterMedia {
        int id PK
        int chapter FK
        int media FK
        string role "cover, attachment, gallery"
        int order
    }

    ApplicationProfile {
        int id PK
        string person FK
        string name "zum Beispiel METAS Data Engineer"
        string lang
        string headline
        string design "a, b"
        string variant "onepager, full"
        string palette
        int access_key FK
    }

    ProfileChapter {
        int id PK
        int profile FK
        int chapter FK
        int order
    }

    ProfileSkill {
        int id PK
        int profile FK
        int skill FK
        int order
    }
```

### Zuordnung alt zu neu (abgeschlossen)

Die alten Tabellen existieren nicht mehr; die Spalte "Heute" nennt den frueheren Stand.

| Heute | Neu | Hinweis |
|---|---|---|
| `Experience` | `Chapter` mit `kind=work` | `role` -> `title`, `company` -> `organisation`, `description` -> `details`, `media` -> `ChapterMedia(role=attachment)` |
| `Education` | `Chapter` mit `kind=education` | `degree` -> `title`, `institution` -> `organisation` |
| `TimelineEntry` | `Chapter` mit `kind=milestone` | nur Beginn, kein Ende |
| Hobbys in `cv_extras.toml` | `Chapter` mit `kind=hobby` | Zeitraum optional, Ende leer = bis heute (Vorgabe 2026-12-04) |
| `Certificate.experience` / `.education` | `Certificate.chapter` | ein Fremdschluessel statt zwei |
| `Project` | `Chapter` mit `kind=project` | Entscheid 17: `subtype` `code` oder `woodwork`, `repo_url`, `url`, `show_in_pdf`, Sichtbarkeit `key`. Die Tabelle `Project` ist entfernt (0030) |
| `Skill`, `SkillCategory`, `Technology`, `SocialLink`, `AccessKey` | unveraendert | |
| `Person.photo`, `Person.photo_funny` | unveraendert | |
| neu | `SpokenText`, `ChapterMedia`, `ApplicationProfile`, `ProfileChapter`, `ProfileSkill` | Sprechtext getrennt vom Anzeigetext |

### Vorschlag zur Umsetzung

- Die Datenmigration (U1-2) hat die Altdaten kopiert (Migration 0019, umkehrbar). Die alten Tabellen sind mit Migration 0030 (U1-7, #174) entfernt; vorher uebertraegt 0030 `Certificate.experience`/`.education` auf `Certificate.chapter` (nur wo noch kein Kapitel gesetzt ist). 0030 ist nicht umkehrbar fuer Daten: rueckwaerts entstehen leere Tabellen. Vor dem Deploy ist die Live-Datenbank zu sichern (Dump).
- Die API liefert nur noch `chapters` (`experiences`, `educations`, `projects`, `timeline_entries` und ihre Endpunkte `/api/experiences/`, `/api/educations/`, `/api/projects/`, `/api/timeline/` sind entfernt, #174). Das PDF (U1-5, #172) liest nur noch aus den Kapiteln: `work` als Berufserfahrung, `education` als Ausbildung, `project` als Projekte, `hobby` als Hobbys; Meilensteine kommen nicht ins PDF. Der Export ist nur fuer Staff und ruft daher auch `key`-Kapitel ab, `private` und unveroeffentlichte Kapitel nie. `apps/exports` liest die alten Tabellen nicht mehr (auch Zeugnisse und Sitemap nicht).
- Schutz bleibt wie heute: Felder der `Person` werden ohne Schluessel geschwaerzt. Neu steuert `Chapter.visibility`, ob ein ganzes Kapitel oeffentlich, nur mit Schluessel oder privat ist. PDF und Audio geben nur `public` aus, ausser das Profil hat einen Schluessel (Schutztest je Ausgabekanal, siehe #33).
- Der Umfang der Profile folgt O5: zuerst Auswahl und Reihenfolge von Kapiteln und Faehigkeiten. Projekte sind Kapitel (`kind=project`) und werden im Profil wie andere Kapitel gewaehlt; bis dahin gilt `projects=` beim Export (liest aus den Kapiteln).

### Entschieden (Nicolas, 2026-12-05)

1. `Experience` und `Education` gehen im Kapitel auf.
3. Hobby-Zeitraum wird als Jahreszahl oder als Datum erfasst und so angezeigt, keine Anzeige als Alter.
4. Die Genauigkeit (Jahr, Monat, Tag) ist ein eigenes Feld (`start_precision`, `end_precision`).
2. Sichtbarkeit pro Kapitel (public, key, private). Die Felder der Person (Telefon, Adresse, Zivilstand, Geburtsdatum) bleiben wie heute einzeln geschwaerzt.

Offen ist nur noch die Abnahme des ERD.

### Sichtbarkeit je Art (Entscheid 17)

| Inhalt | Stufe |
|---|---|
| Hauptfoto (`Person.photo`) | `public` |
| Kapitel `work`, `education`, `hobby`, `milestone` | `public` |
| Kapitel `project` (Code, Holzwerk) | `key` |
| Zeugnisse und Zertifikatsdateien, alle weiteren Fotos und Medien (`ChapterMedia`) | `key` |

`key` heisst: nur mit Zugangsschluessel (`?key=`) sichtbar, ohne Schluessel fehlt das Kapitel ganz (auch der Titel) und die Medien-URL ist leer. `private` bleibt fuer Eintraege, die nur im Admin sichtbar sind.

### Ist-Stand Kapitelmodell (Stufe 1, Story #35)

Umgesetzt: `Chapter`, `ChapterMedia` und `Certificate.chapter` (Migration 0018), Datenuebernahme (Migration 0019; der Code liegt eingefroren in `apps/cv/migrations/_legacy_chapters.py`, damit eine leere Datenbank weiter von null migriert), Admin-Registrierung, Abbau der alten Tabellen samt `Chapter.legacy_model`/`legacy_id` (Migration 0030). Noch nicht umgesetzt: `SpokenText`, `ApplicationProfile`, `ProfileChapter`, `ProfileSkill`, API und Serializer.

- `Chapter.person` ist Pflicht-FK; `start` ist per Check-Constraint nur bei `kind=hobby` leer.
- `end` wird beim Speichern nach `end_precision` normalisiert (year: 31.12., month: letzter Tag).
- Uebernahme (Migration 0019, historisch): Experience -> work (month), Education -> education (year), TimelineEntry -> milestone (day), Project -> project (key; `code` nur mit `repo_url`, sonst leerer Untertyp; `start` = Anlagedatum, da Projekte kein Datum haben; `Project.media` -> ChapterMedia gallery), Hobbys aus `cv_extras.toml` (start leer).
