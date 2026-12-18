# Vertrag: `chapters` in `GET /api/cv/`

Eingefroren 2026-12-07 fuer die parallelen Straenge B (Modell und Migration) und C (Radio-Frontend). Aenderungen nur gemeinsam. Das Frontend waehlt die Sprache selbst (`title` ist EN, `title_de` ist DE, wie bei den bestehenden Listen; leeres `_de` faellt auf EN zurueck).

## Antwort

`GET /api/cv/` liefert zusaetzlich zu den Feldern der Person und `certificates` das Feld `chapters` (die frueheren Listen `experiences`, `educations`, `projects`, `timeline_entries` sind mit #174 entfernt): Liste von Kapiteln, sortiert nach `order`, dann `start` absteigend.

Sichtbarkeit (Entscheid 17), serverseitig gefiltert an einer Stelle:

- `public`: immer enthalten.
- `key`: nur enthalten, wenn `access_granted` true ist (gueltiger Zugangsschluessel). Ohne Schluessel fehlt das Kapitel ganz, auch der Titel.
- `private`: nie enthalten (nur Admin-Endpunkt `/api/admin/cv/`).
- Medien eines Kapitels: Rollen `cover` und `gallery` folgen der Sichtbarkeit des Kapitels (Galerie seit #140), Rolle `attachment` ist `key`: ohne Schluessel ist `url` null.

## Kapitel

| Feld | Typ | Bedeutung |
|---|---|---|
| `id` | int | |
| `kind` | `"work"`, `"education"`, `"hobby"`, `"milestone"`, `"project"` | Art, bestimmt die Bahn im Radio |
| `subtype` | string | `award`, `transition`, `other` (milestone), `code`, `woodwork` (project), sonst leer |
| `slug` | string | nur Projekte (Auswahl im PDF per `projects=slug`), sonst leer. Eindeutig je Person. Additiv ergaenzt |
| `title`, `title_de` | string | Rolle, Abschluss, Hobby, Projektname |
| `short_title`, `short_title_de` | string | Kurzname der Station fuer die Zeitleiste (leer = abgeleitet) |
| `organisation` | string | Firma oder Institution, leer bei Hobby |
| `location` | string | |
| `start` | `"YYYY-MM-DD"` oder null | null nur bei Hobbys ohne bekannten Beginn |
| `start_precision` | `"year"`, `"month"`, `"day"` | Anzeige: `1998`, `03/1998`, `04.03.1998` |
| `end` | `"YYYY-MM-DD"` oder null | null = bis heute. Bei `kind=milestone` immer null (ein Meilenstein ist ein Datum, kein Bereich; `save()` erzwingt das, `end_precision` ist dann `month`). Bei `year` gespeichert als 31.12., bei `month` als letzter Tag des Monats |
| `end_precision` | `"year"`, `"month"`, `"day"` | |
| `summary`, `summary_de` | string | Kurztext (Markdown ohne Formatierung zulaessig) |
| `details`, `details_de` | string | Langtext |
| `visibility` | `"public"`, `"key"` | im API nie `private` |
| `technologies` | `[{"slug": string, "name": string}]` | |
| `media` | `[{"id": int, "role": "cover"/"attachment"/"gallery", "requires_key": bool, "blur": string oder null, "kind": "image"/"document"/"video", "url": string oder null, "alt_text": string, "preview_url": string oder null, "variants": [{"width": int, "url": string}], "width": int oder null, "height": int oder null, "fit": "cover"/"contain", "focal_x": float, "focal_y": float, "credit": object oder null}]` | Additiv (#120). `preview_url`: WebP-Vorschau der ersten PDF-Seite, gleiche Zugriffsstufe und Signatur wie `url` (null ohne Schluessel oder ohne Vorschau). `variants`: verkleinerte WebP-Fassungen (400/800/1600 px, nur schmaler als das Original) fuer `srcset`, gleiche Zugriffsstufe und Signatur (ohne Zugang leer). `width`/`height`: Originalgroesse. `fit`: aufgeloest (`auto` wird im Backend zu `contain` bei transparentem PNG oder stark abweichendem Seitenverhaeltnis, sonst `cover`). `focal_x`/`focal_y`: Fokuspunkt 0..1 (Default 0.5) fuer `object-position`. Ein Eintrag mit `url: null` bedeutet "es gibt ein gesperrtes Dokument". `requires_key` (#147): das Medium braucht den Schluessel auch als `cover`/`gallery` eines oeffentlichen Kapitels. `blur`: nur bei `requires_key` ohne Zugang (nicht im privaten Kapitel) die unscharfe Mini-Vorschau als `data:image/webp;base64,...`, sonst null. `credit` (#153): Bildnachweis eines fremden Bildes `{"author", "source_url", "license", "license_label", "license_url", "modified"}`, null bei eigenen Bildern |
| `certificates` | `[{"id": int, "name": string, "name_de": string, "issuer": string, "issue_date": "YYYY-MM-DD", "url": string oder null, "preview_url": string oder null, "has_file": bool}]` | veroeffentlichte Zertifikate des Kapitels (Additiv). Sichtbarkeit wie das Kapitel; `url` ist die Zertifikatsdatei mit signierter URL wie bei `ChapterMedia` (Stufe `key`, im privaten Kapitel `private`): ohne Zugangsschluessel oder ohne Datei null. `preview_url`: Vorschau der ersten Seite (#120), gleiche Regeln wie `url`. `has_file`: true, wenn eine veroeffentlichte Datei existiert (auch ohne Schluessel, dann ist `url` null: gesperrte Kachel im Radio) |
| `url`, `repo_url` | string | nur Projekte, sonst leer |
| `order` | int | |

`start` wird wie `end` nach Genauigkeit normalisiert: bei `year` gespeichert als 1.1., bei `month` als 1. des Monats.

`Person` liefert zusaetzlich `public_email` (Kontaktadresse, immer unmaskiert, auch ohne Schluessel, leer = nicht anzeigen; `email` bleibt ohne Schluessel maskiert) sowie `tagline` und `tagline_de` (bereits vorhanden).

## Beispiel

```json
{
  "access_granted": false,
  "chapters": [
    {
      "id": 1, "kind": "work", "subtype": "",
      "title": "Senior Data Engineer", "title_de": "Senior Dateningenieur",
      "short_title": "METAS", "short_title_de": "METAS",
      "organisation": "Eidgenoessisches Institut fuer Metrologie METAS", "location": "Bern",
      "start": "2023-11-01", "start_precision": "month",
      "end": null, "end_precision": "month",
      "summary": "Data platform for metrology.", "summary_de": "Datenplattform fuer die Metrologie.",
      "details": "", "details_de": "",
      "visibility": "public",
      "technologies": [{"slug": "python", "name": "Python"}],
      "media": [],
      "url": "", "repo_url": "", "order": 0
    },
    {
      "id": 2, "kind": "hobby", "subtype": "",
      "title": "Football", "title_de": "Fussball",
      "short_title": "", "short_title_de": "",
      "organisation": "", "location": "",
      "start": "1982-01-01", "start_precision": "year",
      "end": "1988-12-31", "end_precision": "year",
      "summary": "", "summary_de": "", "details": "", "details_de": "",
      "visibility": "public", "technologies": [], "media": [],
      "url": "", "repo_url": "", "order": 0
    }
  ]
}
```

## Stack und Sprachen: `skill_categories` (U4-19, #121)

`GET /api/cv/` liefert wie bisher `skill_categories` (nur veroeffentlichte Kategorien, Skills und Technologien, Reihenfolge `order`). Additiv neu: `Technology.show_in_radio` (bool, Default `false`) in jeder Technologie von `skill_categories[].skills[].technologies[]` und in `/api/technologies/`. Der Radio-Player liest daraus die Station Stack (nur Technologien mit `show_in_radio`, Stufe = `skills[].level`) und die Station Sprachen (Kategorie mit `name` oder `name_de` "Languages"); Regeln und Fallback siehe `radio-poc-port.md`, Abschnitt Abweichungen.

## Bildnachweise (#153)

`GET /api/media-credits/` (anonym, ohne Schluessel): Liste `[{"credit", "chapters": [{"title", "title_de"}]}]` aller fremden Bilder, die oeffentlich sichtbar sind (Titelbild und Galerie oeffentlicher Kapitel, nicht `requires_key`, veroeffentlicht). Seit #157 gruppiert das Backend identische Nachweise (gleicher Urheber, gleiche Lizenz inkl. Label und URL, gleiches `modified`) zu einem Eintrag. `credit` entspricht dem Nachweis am Bild; `source_url` ist die gemeinsame Quelle, wenn alle gleich sind, sonst `https://<host>/` wenn alle denselben Host haben, sonst die erste Quelle. `chapters` nennt jedes Kapitel einmal in Kapitelreihenfolge. Sortiert nach dem ersten Auftreten (Kapitel-, dann Bildreihenfolge). Die Datenschutzseite zeigt eine Zeile je Gruppe unter "Bildnachweise", z. B. "Bild: Lucide Icons, ISC License (bearbeitet): METAS, BAZG, USZ". Das Label an Kacheln, Grossansicht und Liste lautet "Bild:" / "Image:".

Felder am `MediaAsset`: `license` (`own`, `cc0`, `cc-by-3.0`, `cc-by-4.0`, `cc-by-sa-3.0`, `cc-by-sa-4.0`, `pd`, `other`; Default `own`), `credit_author`, `credit_source_url`, `license_name`, `license_url` (nur bei `other`), `credit_modified`. Ausser bei `own` sind Urheber und Quelle Pflicht, bei `other` zusaetzlich Name und URL der Lizenz (Admin-API `PATCH .../media/<id>/` prueft mit den gespeicherten Werten, Django-Admin ueber `clean()`). Fremde Bilder werden hochgeladen und lokal ausgeliefert, nie direkt verlinkt.

## Admin: Schutz vor veraltetem Formular (#162)

Gilt fuer `PATCH`/`PUT /api/admin/chapters/<id>/` und `PATCH`/`PUT /api/cv/<slug>/` (Person). Ein Formular, das lange offen war, darf neuere Daten (zum Beispiel von einem Skript) nicht ueberschreiben (optimistische Sperre).

- Lesen: Kapitel (`/api/admin/chapters/`) und Person (`/api/cv/`, `/api/admin/cv/`) liefern das schreibgeschuetzte Feld `updated_at` (ISO 8601 mit Offset, Mikrosekunden).
- Schreiben: der Client schickt den geladenen Wert im Body als `expected_updated_at`. Gewaehlt ist ein Body-Feld statt `If-Unmodified-Since` oder `If-Match`: HTTP-Datumswerte haben nur Sekundenaufloesung, ein Skript im selben Moment bliebe unbemerkt, und das Feld reist mit dem JSON, das die Admin-Oberflaeche ohnehin baut.
- Ist der gespeicherte Datensatz neuer als `expected_updated_at`, antwortet der Server `409` mit `{"detail": "...", "code": "stale_update", "current_updated_at": "..."}` und speichert nichts. Gleicher Wert: speichert normal; neuer Wert danach in der Antwort.
- Ohne das Feld (oder leer/`null`) wird nicht geprueft: Skripte und der Django-Admin arbeiten wie bisher. Ein Wert, der kein ISO-8601-Datum mit Offset ist, gibt `400` (`expected_updated_at`).
- Umsetzung: `apps/cv/concurrency.py` (`OptimisticLockMixin`, geprueft vor dem Speichern). Medien eines Kapitels (`/media/`) aendern `updated_at` des Kapitels nicht.
- Vue-Admin: oeffnet ein Kapitel mit dem frisch geladenen Datensatz (nicht mit der alten Liste), sendet beim Bearbeiten nur die geaenderten Felder plus `expected_updated_at` (ein Speichern ohne Aenderung sendet nur den Token) und zeigt bei `409` "Inzwischen geaendert" (DE/EN) mit der Aktion "Neu laden", die den gespeicherten Stand zeigt statt zu ueberschreiben. Die Personenseite sendet das ganze Formular plus `expected_updated_at` und zeigt dieselbe Meldung.
