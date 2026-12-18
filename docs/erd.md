# Entity-Relationship Diagram

The CV domain has one root entity (`Person`) with several owned collections and two pure lookup tables (`Technology`, `SkillCategory`).

```mermaid
erDiagram
    Person ||--o{ Experience      : has
    Person ||--o{ Education       : has
    Person ||--o{ Project         : owns
    Person ||--o{ Certificate     : holds
    Person ||--o{ SocialLink      : has
    Person ||--o{ TimelineEntry   : anchors
    Person  }o--o| MediaAsset     : "photo (FK, nullable)"

    Experience  }o--o{ Technology : "uses (M2M)"
    Project     }o--o{ Technology : "uses (M2M)"
    Project     }o--o{ MediaAsset : "shows (M2M)"

    Skill       }o--|| SkillCategory : "in"
    Skill       }o--o{ Technology    : "implies (M2M)"
    Certificate ||--o| MediaAsset    : "attaches"
    Experience  }o--o| MediaAsset    : "attaches"
    Person      ||--o{ AccessKey     : "issues"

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
    }

    Experience {
        int id PK
        string person FK
        string role
        string role_de
        string company
        string location
        date start_date
        date end_date
        string description
        string description_de
        int media FK
    }

    Education {
        int id PK
        string person FK
        string degree
        string degree_de
        string institution
        string location
        date start_date
        date end_date
        string description
        string description_de
    }

    Certificate {
        int id PK
        string person FK
        int experience FK
        int education FK
        string name
        string name_de
        string issuer
        date issue_date
        string description
        string description_de
        int media FK
    }

    Project {
        string slug PK
        string person FK
        string name
        string name_de
        string summary
        string summary_de
        string description
        string description_de
        string url
        string repo_url
    }

    Technology {
        string slug PK
        string name
        string category
        bool show_in_radio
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

    TimelineEntry {
        int id PK
        string person FK
        date date
        string kind
        string title
    }

    MediaAsset {
        int id PK
        string file
        string alt_text
        string kind
    }
```

## Conventions

| Convention | Rule | Reason |
|---|---|---|
| Foreign keys | `on_delete=PROTECT` | Prevent accidental cascading wipes; an admin must explicitly clear children before deleting a parent. |
| Mixin | `Orderable` ABC supplies `order`, `is_published`, `created_at`, `updated_at`; `Meta.ordering = ["order", "id"]` | One place to change publication and ordering semantics. |
| Bilingual fields | `field` (EN, canonical) + `field_de` (DE, optional) | Avoids the migration friction of `django-modeltranslation`; frontend picks via `pickLocalized()`. |
| Indexed lookups | `slug` columns indexed + unique on `Person`, `Project`, `Technology`, `SkillCategory` | URL-friendly identifiers stable across migrations. |
| Date ordering | `Experience.Meta.ordering = ["-start_date", "order"]` (newest first) | Most recent role surfaces top of the CV. |

## Why the `Person` root

This is a single-person CV. The data model is deliberately Person-rooted rather than multi-tenant: every owned collection has a FK to `Person`. The single-row constraint is enforced by convention (the seed command creates exactly one) rather than by schema - leaves the door open for multi-CV instances later.

## Migration churn warning

The `Orderable` mixin + bilingual field pattern means every schema migration touches many rows. Migrations are designed to be additive: prefer adding nullable columns over reshaping existing ones. Look at the existing chain in `backend/apps/cv/migrations/` for the established pattern (initial → AccessKey + sensitive person fields → Technology icon removal → Experience media FK).

## Zielmodell Kapitel (Entwurf, wartet auf Abnahme, Story #34)

Entwurf zu O2 in `docs/concept/antworten.md`. Das Kapitel ist die gemeinsame Quelle fuer Web, PDF und Audio. Heute heissen die Quellen `Experience`, `Education` und `TimelineEntry`, dazu kommen Hobbys (bisher nur Text in `cv_extras.toml`).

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

### Zuordnung alt zu neu

| Heute | Neu | Hinweis |
|---|---|---|
| `Experience` | `Chapter` mit `kind=work` | `role` -> `title`, `company` -> `organisation`, `description` -> `details`, `media` -> `ChapterMedia(role=attachment)` |
| `Education` | `Chapter` mit `kind=education` | `degree` -> `title`, `institution` -> `organisation` |
| `TimelineEntry` | `Chapter` mit `kind=milestone` | nur Beginn, kein Ende |
| Hobbys in `cv_extras.toml` | `Chapter` mit `kind=hobby` | Zeitraum optional, Ende leer = bis heute (Vorgabe 2026-12-04) |
| `Certificate.experience` / `.education` | `Certificate.chapter` | ein Fremdschluessel statt zwei |
| `Project` | `Chapter` mit `kind=project` | Entscheid 17: `subtype` `code` oder `woodwork`, `repo_url`, `url`, `show_in_pdf`, Sichtbarkeit `key`. Die Tabelle `Project` bleibt bis zum Abbau als Rueckfall |
| `Skill`, `SkillCategory`, `Technology`, `SocialLink`, `AccessKey` | unveraendert | |
| `Person.photo`, `Person.photo_funny` | unveraendert | |
| neu | `SpokenText`, `ChapterMedia`, `ApplicationProfile`, `ProfileChapter`, `ProfileSkill` | Sprechtext getrennt vom Anzeigetext |

### Vorschlag zur Umsetzung

- Die Datenmigration (U1-2) kopiert die Altdaten und ist umkehrbar. Die alten Tabellen bleiben, bis API und Admin umgestellt sind, danach werden sie entfernt.
- Die API (U1-3) liefert `experiences`, `educations` und `timeline` weiterhin in der heutigen Form, abgeleitet aus den Kapiteln. Frontend laeuft so unveraendert weiter. Das PDF (U1-5, #172) liest nur noch aus den Kapiteln: `work` als Berufserfahrung, `education` als Ausbildung, `project` als Projekte, `hobby` als Hobbys; Meilensteine kommen nicht ins PDF. Der Export ist nur fuer Staff und ruft daher auch `key`-Kapitel ab, `private` und unveroeffentlichte Kapitel nie. `apps/exports` liest die alten Tabellen nicht mehr (auch Zeugnisse und Sitemap nicht).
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

Umgesetzt: `Chapter`, `ChapterMedia` und `Certificate.chapter` (Migration 0018), Datenuebernahme (Migration 0019, `apps/cv/chapters.py`), Admin-Registrierung. Noch nicht umgesetzt: `SpokenText`, `ApplicationProfile`, `ProfileChapter`, `ProfileSkill`, API und Serializer.

- `Chapter.person` ist Pflicht-FK; `start` ist per Check-Constraint nur bei `kind=hobby` leer.
- `end` wird beim Speichern nach `end_precision` normalisiert (year: 31.12., month: letzter Tag).
- Uebernahme: Experience -> work (month), Education -> education (year), TimelineEntry -> milestone (day), Project -> project (key; `code` nur mit `repo_url`, sonst leerer Untertyp; `start` = Anlagedatum, da Projekte kein Datum haben; `Project.media` -> ChapterMedia gallery), Hobbys aus `cv_extras.toml` (start leer).
