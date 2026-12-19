# Audio U5 Welle 1: Vertrag fuer die Umsetzung

Stand 2026-12-19, Branch `feature/radio-audio`. Grundlage: `docs/concept/plan-audio.md`
(Roadmap U5, Welle 1 = alles ohne Content und ohne Kosten). Stil wie `admin-umbau.md`.
Drei Agenten bauen parallel und ohne Absprache: **Backend**, **Admin-Frontend**, **Radio**.
Alles, was hier mit Namen steht, ist bindend (Felder, Routen, JSON, TS-Typen, Dateien).
Abweichungen nur ueber den Integrator, der diesen Vertrag nachfuehrt (Abschnitt "Stand").

Harte Regeln fuer alle: kein ElevenLabs-Aufruf, kein API-Schluessel vorhanden, jedes HTTP zu
ElevenLabs in Tests gemockt; keine `.env`-Dateien lesen oder aendern; nur ASCII-Bindestrich;
alle sichtbaren Texte per vue-i18n DE/EN; strict TS ohne `any`; Python strict typisiert mit
Docstrings; Backend 100 % Coverage.

## 1. Begriffe und Konstanten

| Name | Werte |
|---|---|
| Sprache `lang` | `de`, `en` |
| Station `key` | `role`, `stack`, `exp`, `edu`, `lang`, `contact` (= `StationId` in `frontend/src/radio/stations.ts`) |
| Intro `key` | `all`, `work`, `education`, `hobby`, `project`, `milestone` (`all` + `TimeLane` aus `frontend/src/radio/core/types.ts`) |
| Outro `key` | `all` |
| Kapitel `key` | `""` (leer; das Kapitel steckt im FK) |
| SpeechText `kind` | `chapter`, `station`, `intro`, `outro` |
| SpeechText `status` (gespeichert) | `draft`, `approved` |
| SpeechText `state` (abgeleitet) | `draft`, `approved`, `generated`, `stale` |

Backend-Konstanten (in `apps/cv/audio/constants.py`):
`AUDIO_LANGS = ("de", "en")`, `STATION_KEYS`, `INTRO_KEYS`, `OUTRO_KEYS = ("all",)`,
`SPEECH_TEXT_MAX_CHARS = 2000`, `DEFAULT_AUDIO_MODEL = "eleven_v3"` (Audio-Tags),
`DEFAULT_VOICE_SETTINGS = {"stability": 0.5, "similarity_boost": 0.75, "style": 0.0,
"use_speaker_boost": True}`, `CHARS_PER_SECOND = 15` (Schaetzung der Sprechdauer),
`OUTPUT_FORMAT = "mp3_44100_128"`, `PLAN_TOKEN_MAX_AGE = 900` (s).

Die Stimmeinstellungen sind in Welle 1 eine Konstante (kein Personenfeld); sie gehen in den
Hash und werden je Clip gespeichert (Herkunft). **Vor dem ersten Lauf pruefen**: die Felder
von `DEFAULT_VOICE_SETTINGS` stammen aus der Zeit von `eleven_multilingual_v2`; ob `eleven_v3`
alle Felder und Wertebereiche (z. B. `stability`, `style`, `use_speaker_boost`) gleich
akzeptiert, ist nicht verifiziert. Vor der ersten Erzeugung gegen die ElevenLabs-Doku pruefen
und bei Bedarf anpassen (aendert den Hash, also nur vor dem ersten Lauf kostenlos).

Audio-Tags: eckige Klammern `[...]` im Sprechtext (z. B. `[thoughtful]`, `[short pause]`,
`[chuckling]`) sind Anweisungen an `eleven_v3`, sie werden nicht vorgelesen. Sie gehen
unveraendert an ElevenLabs und in den Hash, zaehlen bei Zeichen, Dauer-Schaetzung und Kosten
mit (verrechnet) und werden von der Wiederholungspruefung entfernt.

## 2. Datenmodell (Backend, `apps/cv/models.py`, Migration `0037_audio`)

### Person (neue Felder)

| Feld | Typ | Vorgabe |
|---|---|---|
| `radio_audio_show_enabled` | `BooleanField` ("Sendung starten": Stationen) | `False` |
| `radio_audio_timetravel_enabled` | `BooleanField` ("Zeitreise Podcast": Kapitel, Intro, Outro) | `False` |
| `radio_voice_id` | `CharField(max_length=64, blank=True)`, Regex `^[A-Za-z0-9]*$` | `""` |
| `radio_audio_model` | `CharField(max_length=64)`, Regex `^[a-z0-9_]+$` | `"eleven_v3"` |
| `radio_audio_langs` | `JSONField` (Liste, Teilmenge von `["de","en"]`, ohne Duplikate, Reihenfolge de vor en) | `["de", "en"]` (callable `default_audio_langs`) |

Beide aus: `/api/cv/` liefert `"audio": null`, das Radio nutzt den stummen SpeechPort,
Clip-Dateien sind fuer Besucher 404 (Staff darf weiter anhoeren). Nur einer aus: dieser Teil
bleibt stumm (Stationen bei `show` aus; Kapitel, Intro, Outro bei `timetravel` aus), seine
Clips sind fuer Besucher 404. Rauschen, Burst, Warp (FxPort, Uebergangston) und der
Ton-Schalter des Besuchers bleiben unveraendert. Das Radio zeigt keinen Text zum Mitlesen.

### SpeechText

| Feld | Typ |
|---|---|
| `kind` | `CharField(16, choices)`, db_index |
| `chapter` | `FK Chapter, null=True, blank=True, on_delete=CASCADE, related_name="speech_texts"` |
| `key` | `CharField(16, blank=True)` |
| `lang` | `CharField(2, choices de/en)` |
| `text` | `TextField(blank=True, max_length=2000)` |
| `status` | `CharField(16, choices draft/approved, default draft)`, db_index |
| `approved_at` | `DateTimeField(null=True, blank=True)` |
| `approved_source_hash` | `CharField(64, blank=True)` |
| `created_at` / `updated_at` | `auto_now_add` / `auto_now` |

Constraints (SQLite-Tests und Postgres, darum bedingt statt `nulls_distinct`):
`UniqueConstraint(fields=["chapter", "lang"], condition=Q(chapter__isnull=False),
name="speechtext_unique_chapter")` und `UniqueConstraint(fields=["kind", "key", "lang"],
condition=Q(chapter__isnull=True), name="speechtext_unique_global")`.
Regeln (`clean()` und Serializer): `chapter` genau dann gesetzt, wenn `kind=chapter`, dann
`key=""`; `station` -> `key` in Stationen; `intro` -> `key` in Intro-Keys; `outro` -> `key="all"`.
Ordering `["kind", "chapter_id", "key", "lang"]`.

### AudioClip

| Feld | Typ |
|---|---|
| `speech_text` | `FK SpeechText, null=True, blank=True, on_delete=SET_NULL, related_name="clips"` |
| `text_hash` | `CharField(64, unique=True)` |
| `text` | `TextField` (genau der gesendete Text, Herkunft) |
| `lang` | `CharField(2)` |
| `voice_id` | `CharField(64)` |
| `model` | `CharField(64)` |
| `settings` | `JSONField` (gesendete `voice_settings`) |
| `file` | `FileField(upload_to=audio_upload_to)` -> `audio/<text_hash>.mp3` |
| `characters` | `PositiveIntegerField` (`len(text)`) |
| `duration_ms` | `PositiveIntegerField(null=True, blank=True)` (ab v1.11: aus der Dateigroesse, siehe Nachtrag Welle 3) |
| `created_at` | `auto_now_add` |

`AudioClip.delete()` loescht auch die Datei. Ordering `["-created_at"]`.

### Hashes (`apps/cv/audio/hashing.py`)

```python
def canonical(data: Mapping[str, Any]) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")

def text_hash(text: str, voice_id: str, model: str, settings: Mapping[str, Any],
              output_format: str = OUTPUT_FORMAT) -> str:
    # sha256 hex of canonical({"model", "output_format", "settings", "text", "voice_id"})

def chapter_source_hash(chapter: Chapter, lang: str) -> str:
    # sha256 hex of canonical({"title", "organisation", "start", "start_precision",
    #   "end", "end_precision", "summary", "details"})
    # de: title_de, summary_de, details_de; en: title, summary, details;
    # start/end als ISO-Datum oder None. Keine Fallbacks zwischen den Sprachen.
```

Der Text geht unveraendert in den Hash (die API trimmt Leerraum beim Speichern). Die Sprache
ist nicht im Hash (gleicher Text, gleiche Stimme = gleicher Clip).

### Abgeleiteter Zustand `state` (`apps/cv/audio/state.py`, eine Funktion fuer alle)

`current_hash(st, person)` = `text_hash(st.text, person.radio_voice_id, person.radio_audio_model,
DEFAULT_VOICE_SETTINGS)`. Reihenfolge der Pruefung:

1. `status == draft` -> `draft`
2. `kind == chapter` und `chapter_source_hash(chapter, lang) != approved_source_hash` -> `stale`
3. `AudioClip` mit `text_hash == current_hash` existiert -> `generated`
4. sonst `approved`

Nur `generated` wird an Besucher ausgeliefert. Veraltet heisst also stumm, bis neu
abgenommen wird; die erneute Abnahme kostet nichts, wenn der Text gleich blieb (gleicher Hash,
Clip im Cache). Ein Kapitel privat stellen oder loeschen kostet ebenso nichts: privat = Clip
bleibt; geloescht = SpeechText weg (CASCADE), Clip bleibt als Waise (SET_NULL) bis zum
Aufraeumen.

Verwaist (`orphan`) ist ein Clip, wenn `speech_text` null ist oder sein `text_hash` nicht dem
`current_hash` seines SpeechTexts entspricht (Text, Stimme, Modell geaendert).

## 3. Oeffentliches Payload `GET /api/cv/` (und `/api/admin/cv/`)

`PersonDetailSerializer` bekommt das Feld `audio` (immer vorhanden, `null` wenn beide Schalter
aus). Sprechtexte und Voice-ID erscheinen nie darin (Test mit und ohne Schluessel).
Serializer `RadioAudioSerializer` (drf-spectacular Komponente `RadioAudio`, nullable).
Builder: `apps/cv/audio/access.py: audio_payload(person, *, access_granted: bool,
include_private: bool) -> dict | None`, konstante Query-Anzahl.

```json
"audio": {
  "show": true,
  "timetravel": true,
  "langs": ["de", "en"],
  "stations": { "role": { "de": "/media/audio/<hash>.mp3", "en": "/media/audio/<hash>.mp3" } },
  "chapters": { "12": { "de": "/media/audio/<hash>.mp3?sig=<token>" } },
  "intro": { "all": { "de": "/media/audio/<hash>.mp3" }, "work": { "en": "..." } },
  "outro": { "de": "/media/audio/<hash>.mp3", "en": "..." }
}
```

- `stations` nur bei `show`, `chapters`, `intro`, `outro` nur bei `timetravel`, sonst `{}`.
- Eintraege nur fuer `state == generated` und `lang in radio_audio_langs`; fehlende Clips
  fehlen als Schluessel (nie `null`, nie `""`). Leere Maps bleiben `{}`.
- Kapitel-Schluessel = Kapitel-`id` als String. Sichtbarkeit exakt wie
  `chapters_api.visible_chapters`: `public` immer, `key` nur mit gueltigem `?key=`, `private`
  nur im Admin (`include_private`).
- URLs: `media_access.path_url(path, storage_url=..., level=..., access_granted=...)`.
  Stationen, Intro, Outro: Stufe `public` (plain URL). Kapitel: Stufe der Kapitel-Sichtbarkeit
  (`public` -> plain, `key` -> signiert mit `?sig=`, nur bei Zugriff).

TS-Typen (Radio, `frontend/src/radio/types.ts`):

```ts
export type AudioLang = "de" | "en";
export type AudioIntroKey = "all" | TimeLane;
export type AudioUrls = Partial<Record<AudioLang, string>>;
export interface RadioAudio {
  show: boolean;
  timetravel: boolean;
  langs: AudioLang[];
  stations: Partial<Record<StationId, AudioUrls>>;
  /** Key = chapter id as string. */
  chapters: Record<string, AudioUrls>;
  intro: Partial<Record<AudioIntroKey, AudioUrls>>;
  outro: AudioUrls;
}
// RadioData bekommt: audio: RadioAudio | null  (Fixture: null)
```

## 4. Auslieferung der Dateien (`apps/cv/media_access.py`)

- `serve_protected_media`: Pfade unter `audio/` werden ueber `AudioClip.file` aufgeloest (nicht
  `MediaAsset`). Stufe aus `apps/cv/audio/access.py: clip_level(clip) -> str`:
  `private`, wenn Clip verwaist, SpeechText nicht `generated`, der Schalter seines Teils aus
  (Station: `show`; Kapitel, Intro, Outro: `timetravel`) oder Sprache nicht in
  `radio_audio_langs`; sonst Kapitel-Clip = Kapitel-Sichtbarkeit, Station/Intro/Outro = `public`.
- Zugriff wie bisher (`_allowed`): `public` frei, Staff alles, `key` nur mit gueltiger
  Signatur, `private` nur Staff. Alles andere 404.
- Neu fuer `audio/` (Safari braucht es): ein einzelner `Range: bytes=a-b` / `bytes=a-` /
  `bytes=-n` wird mit `206`, `Content-Range` und `Accept-Ranges: bytes` beantwortet; ein
  Bereich ab oder hinter dem Dateiende (oder `bytes=-0`) `416`; ein nicht unterstuetzter
  Range-Header (mehrere Bereiche, andere Einheit, `b < a`, ungueltig) wird ignoriert (RFC 9110,
  Abschnitt 14.2); ohne Range `200` mit `Accept-Ranges: bytes`. Content-Type `audio/mpeg`. Cache-Header wie
  bisher (public `public, max-age=3600`, sonst `private, no-store`).

## 5. Admin-API (alle `IsAdminUser`, ohne Pagination, JSON-Listen als Array)

Code in `apps/cv/audio/serializers.py` und `apps/cv/audio/views.py`, Routen in
`apps/cv/urls.py`. Optimistic Locking wie `concurrency.py`: `expected_updated_at` im Body,
409 `stale_update`.

| Methode, Pfad | Zweck |
|---|---|
| `GET /api/admin/speech-texts/` | Liste; Filter `?kind=`, `?chapter=`, `?key=`, `?lang=`, `?status=` |
| `POST /api/admin/speech-texts/` | anlegen (immer `draft`); Duplikat -> 400 `{"code": "duplicate"}` |
| `GET/PATCH/DELETE /api/admin/speech-texts/{id}/` | lesen, aendern (nur `text`), loeschen (204) |
| `POST /api/admin/speech-texts/{id}/approve/` | Body `{expected_updated_at?}`; setzt `approved`, `approved_at=now`, `approved_source_hash` (Kapitel: aktueller Quell-Hash, sonst `""`); leerer Text -> 400 `{"code": "empty_text"}` |
| `POST /api/admin/speech-texts/{id}/unapprove/` | zurueck auf `draft`, `approved_at=null`, `approved_source_hash=""` |
| `POST /api/admin/speech-texts/approve-drafts/` | Body `{preview?: bool}`; nimmt alle Entwuerfe mit Text ab wie `approve` (Kapitel mit aktuellem Quell-Hash); leere Entwuerfe bleiben. Antwort `{count, preview}`; `preview=true` zaehlt nur. Admin-Karte "Entwuerfe abnehmen": zaehlen, dann bestaetigen |
| `GET /api/admin/speech-texts/repetitions/?lang=de` | Wiederholungspruefung (`lang` optional = beide) |
| `GET/PATCH /api/admin/audio/settings/` | Audio-Einstellungen der Person (eigener Endpunkt, nicht `/api/cv/`) |
| `GET /api/admin/audio/summary/` | Zaehler fuer Uebersicht und Audio-Seite |
| `GET /api/admin/audio/plan/?kind=&chapter_kind=&lang=` | Plan mit Kosten und Bestaetigungs-Token |
| `POST /api/admin/audio/generate/` | Body `{"token": "..."}`; erzeugt laut Plan |
| `GET /api/admin/audio/clips/` | alle Clips mit Herkunft |
| `GET /api/admin/audio/cleanup/` | Vorschau: welche Clips verwaist sind |
| `POST /api/admin/audio/cleanup/` | loescht alle verwaisten Clips samt Dateien |

PATCH eines `approved` Texts mit geaendertem `text` setzt ihn auf `draft` zurueck
(`approved_at=null`, `approved_source_hash=""`). `kind`, `chapter`, `key`, `lang` sind nach
dem Anlegen read-only (Aenderungsversuch -> 400 mit Feldfehler). Validierungsfehler als
Feld-Map wie ueblich.

### JSON-Formen (TS-Namen fuer `frontend/src/api/admin/audio.ts`)

```ts
export type SpeechKind = "chapter" | "station" | "intro" | "outro";
export type SpeechStatus = "draft" | "approved";
export type SpeechState = "draft" | "approved" | "generated" | "stale";

export interface AudioClipBrief {
  id: number; url: string; created_at: string; duration_ms: number | null;
}
export interface SpeechText {
  id: number;
  kind: SpeechKind;
  chapter: number | null;
  /** Chapter title in this language (fallback EN); "" for non-chapter texts. */
  chapter_title: string;
  key: string;
  lang: AudioLang;
  text: string;
  status: SpeechStatus;
  state: SpeechState;
  approved_at: string | null;
  approved_source_hash: string;
  /** Current chapter source hash; "" for non-chapter texts. */
  source_hash: string;
  characters: number;
  /** characters / 15, one decimal [s]. */
  estimated_seconds: number;
  /** Clip of the current hash, or null. */
  clip: AudioClipBrief | null;
  updated_at: string;
}
export interface SpeechTextCreate { kind: SpeechKind; chapter?: number | null; key?: string; lang: AudioLang; text: string; }
export interface SpeechTextPatch { text: string; expected_updated_at?: string; }

export interface RepetitionWarning {
  type: "opening" | "sequence";
  /** Normalised phrase (lower case, words joined by one space). */
  phrase: string;
  /** Other speech texts with the same phrase, ascending. */
  other_ids: number[];
}
export interface RepetitionResult { id: number; warnings: RepetitionWarning[]; }
export interface RepetitionReport { lang: AudioLang | null; results: RepetitionResult[]; }

export interface AudioSettings {
  radio_audio_show_enabled: boolean;
  radio_audio_timetravel_enabled: boolean;
  radio_voice_id: string;
  radio_audio_model: string;
  radio_audio_langs: AudioLang[];
  updated_at: string;
}
export type AudioSettingsPatch = Partial<Omit<AudioSettings, "updated_at">> & { expected_updated_at?: string };

export interface AudioSummary {
  show: boolean;
  timetravel: boolean;
  langs: AudioLang[];
  counts: Record<SpeechState, number>;
  /** Non-private chapter x enabled language without a non-empty speech text. */
  missing: number;
  clips: number;
  orphan_clips: number;
}

export interface AudioPlanItem {
  speech_text_id: number; kind: SpeechKind; chapter: number | null; key: string;
  lang: AudioLang; label: string; characters: number; text_hash: string;
}
export interface AudioPlan {
  voice_id: string; model: string; settings: Record<string, number | boolean>;
  /** count > 0 and voice id set; a missing API key does not block (generate answers 409). */
  ready: boolean;
  problems: ("no_voice_id" | "no_api_key")[];
  api_key_present: boolean;
  items: AudioPlanItem[];
  count: number;
  characters: number;
  estimated_seconds: number;
  /** Already cached: approved texts in scope whose clip exists. */
  cached: number;
  price_per_1k_chars: number | null;
  currency: string;
  /** characters / 1000 * price, 2 decimals; null without price setting. */
  estimated_cost: number | null;
  token: string;
}
export interface AudioGenerateResult {
  generated: { speech_text_id: number; clip_id: number; text_hash: string; characters: number }[];
  count: number;
  characters: number;
  /** Plan items left: the API run stopped at its time budget; plan and confirm again. */
  remaining: number;
}

export interface AudioClip {
  id: number;
  speech_text: number | null;
  /** e.g. "Kapitel 12 de", "station role en"; "" for orphans without text. */
  label: string;
  text: string; lang: AudioLang; voice_id: string; model: string;
  settings: Record<string, number | boolean>;
  text_hash: string; characters: number; duration_ms: number | null;
  created_at: string; url: string;
  orphan: boolean;
}
export interface AudioCleanupPreview { count: number; ids: number[]; }
export interface AudioCleanupResult { deleted: number; }
```

`label` in Plan und Clip-Liste baut das Backend sprachneutral (`chapter:<id>`,
`station:<key>`, `intro:<key>`, `outro`); das Admin-Frontend uebersetzt es selbst. Fuer
Kapitel steht der Titel in `SpeechText.chapter_title`.

### Wiederholungspruefung (`apps/cv/audio/repetition.py`)

- Basis: alle SpeechTexts einer Sprache mit nicht leerem Text (alle Arten, Entwurf und
  abgenommen). Nur Treffer zwischen **verschiedenen** Texten zaehlen.
- Audio-Tags `[...]` werden vorher entfernt (`repetition.strip_tags`), Tags allein warnen nie.
- Normalisierung: Kleinschreibung, Woerter = `re.findall(r"\w+", text.lower())` (Unicode).
- Saetze: `re.split(r"(?<=[.!?])\s+", text.strip())`.
- `opening`: die ersten 3 Woerter eines Satzes (Saetze mit weniger als 3 Woertern zaehlen
  nicht); Warnung, wenn ein anderer Text derselben Sprache einen Satz gleich beginnt.
- `sequence`: jede Folge von 4 Woertern innerhalb eines Satzes; Warnung, wenn ein anderer
  Text dieselbe Folge enthaelt. Eine `sequence`, die schon als `opening` gemeldet ist, wird
  nicht doppelt gemeldet.
- Je Text und Phrase eine Warnung, sortiert nach `type`, dann `phrase`; hoechstens 20 je Text.
  `results` enthaelt nur Texte mit Warnungen, aufsteigend nach `id`.

### Plan und Erzeugung (`apps/cv/audio/planning.py`)

- Umfang: SpeechTexts mit `state == approved` (also abgenommen, nicht veraltet, ohne Clip),
  nicht leer, `lang` in `radio_audio_langs` und optional gefiltert nach `kind`, `chapter_kind`
  (Kapitelart) und `lang`. Plan geht auch bei ausgeschaltetem Audio (erst erzeugen, dann
  einschalten).
- Kosten: Django-Settings `ELEVENLABS_PRICE_PER_1K_CHARS` (float oder None, aus env, Vorgabe
  None) und `ELEVENLABS_PRICE_CURRENCY` (Vorgabe `"USD"`) in `config/settings/base.py`.
- `token` = `django.core.signing.dumps({"scope": {...}, "hashes": [sortierte text_hash]},
  salt="mycv.audio.plan")`, gueltig `PLAN_TOKEN_MAX_AGE` s.
- `generate` prueft in dieser Reihenfolge und antwortet:
  1. Token fehlt, falsch oder abgelaufen -> 400 `{"code": "invalid_token", "detail": ...}`
  2. `ELEVENLABS_API_KEY` nicht in `os.environ` -> 409 `{"code": "no_api_key", "detail":
     "ELEVENLABS_API_KEY is not set on the server: dry run only, nothing was generated."}`
  3. `radio_voice_id` leer -> 409 `{"code": "no_voice_id", ...}`
  4. ein anderer Lauf haelt die Sperre (`Person.radio_audio_generating_since`, Admin-Seite
     und CLI) -> 409 `{"code": "busy", ...}`
  5. neu berechneter Plan hat andere Hashes -> 409 `{"code": "plan_changed", ...}` (auch ein
     schon benutzter Token, weil der Plan dann erledigt ist)
  6. je Eintrag ElevenLabs aufrufen, Datei speichern, `AudioClip` anlegen; Fehler des
     Anbieters -> 502 `{"code": "provider_error", "detail": ..., "generated": [...]}` (bereits
     erzeugte Clips bleiben); sonst 200 `AudioGenerateResult`. Die API startet nach
     `API_TIME_BUDGET` (45 s) keinen weiteren Eintrag mehr (Rest in `remaining`), damit die
     Anfrage vor dem gunicorn-Timeout (120 s) endet; das CLI hat kein Zeitbudget.

### ElevenLabs-Client (`apps/cv/audio/elevenlabs.py`)

- Nur stdlib (`urllib.request`), keine neue Abhaengigkeit. Basis fest
  `https://api.elevenlabs.io` (Schema-Pruefung, `# nosec B310` mit Begruendung).
- `synthesize(text: str, *, voice_id: str, model: str, settings: Mapping[str, Any]) -> bytes`:
  `POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128`, Header
  `xi-api-key`, `Content-Type: application/json`, `Accept: audio/mpeg`, Body
  `{"text", "model_id", "voice_settings"}`; Timeout 60 s; Antwort hoechstens 20 MB, muss
  nicht leer und `audio/*` sein.
- `api_key_present() -> bool`; Schluessel nur `os.environ["ELEVENLABS_API_KEY"]`, nie in
  Settings, nie geloggt, nie in Fehlermeldungen oder Exceptions. Geloggt werden nur
  `voice_id`, `model`, `characters`, `text_hash`.
- Fehler: `ElevenLabsError` (Status und kurzer Text), `MissingApiKey(ElevenLabsError)`.
- Test-Naht: modulglobale Funktion `_urlopen` (Tests patchen sie; niemals echtes Netz).

### Management Commands (`apps/cv/management/commands/`)

- `speech_texts_export [--output FILE]` (Vorgabe stdout): JSON
  `{"version": 1, "chapters": [...], "stations": {...}, "texts": [...]}`.
  `chapters`: alle Kapitel inkl. privater mit `id, kind, subtype, visibility, title, title_de,
  organisation, location, start, start_precision, end, end_precision, summary, summary_de,
  details, details_de, technologies` (Namen). `stations`: `role` (`full_name, title,
  title_de, tagline, tagline_de, radio_summary, radio_summary_de`), `stack` (Technologien mit
  `show_in_radio`: `name, level, category`), `exp`/`edu` (Kapitel-ids der Art work/education),
  `lang` (`code, name, name_de, cefr`), `contact` (`public_email`, Links `platform, label,
  url`). Keine privaten Personendaten (kein `email`, `phone`, `address`, `date_of_birth`,
  `zivilstand`). `texts`: bestehende Texte im Importformat.
- `speech_texts_import FILE [--dry-run] [--force]`: Eingabe
  `{"texts": [{"kind", "chapter": id|null, "key", "lang", "text"}]}`. Fehlend -> neu als
  `draft`; vorhanden und `draft` mit anderem Text -> aktualisiert; vorhanden und `approved` mit
  anderem Text -> uebersprungen (mit `--force`: Text ersetzt, zurueck auf `draft`); gleich ->
  unveraendert. Ausgabe `created=N updated=N unchanged=N skipped=N`. Zweiter Lauf mit gleicher
  Datei aendert nichts. Ungueltige Eintraege -> `CommandError`, nichts gespeichert (atomar).
- `audio_generate [--kind] [--chapter-kind] [--lang] [--yes]`: ohne `--yes` Trockenlauf
  (Plan ausgeben: Anzahl, Zeichen, Kosten); mit `--yes` erzeugen ueber dieselbe Logik wie die
  API; ohne Schluessel `CommandError` mit klarer Meldung.

### Datenschutz (Migration `0038_privacy_audio`, Daten)

Legt `PrivacySection(key="audio")` an, falls nicht vorhanden, `order` = bisheriges Maximum + 1,
`is_visible=True` (Rueckwaerts: loeschen). Texte (in der Migration mit echten Umlauten):

- EN `title` "Audio track", `body`: "If the radio speaks, the audio track was generated in
  advance with the text-to-speech service ElevenLabs from texts written by me. The audio
  files are delivered from this server. When you play them, no data is sent to ElevenLabs or
  any other third party. Sound only starts after you start the radio and can be switched off
  with the sound switch."
- DE `title_de` "Sprechspur", `body_de`: "Wenn das Radio spricht, wurde die Tonspur vorab mit
  dem Sprachdienst ElevenLabs aus von mir verfassten Texten erzeugt. Die Audiodateien werden
  von diesem Server ausgeliefert. Beim Abspielen gehen keine Daten an ElevenLabs oder andere
  Dritte. Ton gibt es erst, nachdem du das Radio gestartet hast, und der Ton-Schalter schaltet
  ihn ab."

`PublicPrivacySectionListView` blendet `key="audio"` aus, solange beide Schalter aus sind.
Im Admin (Rechtliches) bleibt der Abschnitt normal editierbar.

## 6. Admin-Frontend

Route `/admin/audio`, Name `admin-audio`, Komponente
`@/views/admin/audio/AdminAudioView.vue`; Nav-Eintrag `key: "audio"` nach `legal`, vor
`access`; Locale-Schluessel `adminShell.nav.audio` ("Audio" / "Audio"). Eigene Locales
`views/admin/audio/locales/{de,en}.json` unter Wurzel `adminAudio`, registriert mit
`registerLocales()` wie die anderen Admin-Seiten. Autosave, Save-Pille, 409-Handling,
`AdminCard`, `BiTextField`, `SwitchToggle`, `ChipToggle` wiederverwenden.

Seite Audio: Reiter (WAI-ARIA Tabs, Pfeiltasten, Home/End) statt einer langen Seite. Alle
Reiter bleiben gemountet und werden nur versteckt. Das Abzeichen am Reiter zeigt offene
Eintraege (Sendung, Zeitreise), Wiederholungen (Uebersicht) bzw. verwaiste Clips (Clips).
1. **Uebersicht**: Karte **Einstellungen** (zwei Schalter "Sendung starten" / "Zeitreise
   Podcast" mit Hinweis zu Rauschen und Uebergangston; Voice-ID, Modell, Sprachen), Karte
   **Kapitel** (Zaehler aus `summary`, Kapitel mit veraltetem oder fehlendem Text, Link auf
   `admin-chapter`) und Karte **Wiederholungen** (je Sprache; ohne Treffer eine Zeile).
2. **Sendung**: je Station eine kompakte Zeile (`SpeechRow.vue`): Titel, Status-Chip je
   Sprache (inaktive Sprachen gedimmt), Anhoeren je Sprache mit Clip. Klick klappt den Editor
   (`SpeechTextPair`) auf; er wird beim ersten Oeffnen gemountet und danach nur versteckt,
   damit ungespeicherte Eingaben beim Zuklappen bleiben.
3. **Zeitreise**: Karte **Intro und Outro** (6 Intros, 1 Outro) und je Kapitelart (Beruf,
   Ausbildung, Hobby, Projekte, Meilensteine) eine Karte mit allen Kapiteltexten in
   Podcast-Reihenfolge (nach `start`, dann `order`) mit Jahren; private Kapitel nur mit Text.
   Ueber Sendung und Zeitreise: Filter Alle / Offen (eine aktive Sprache ist Entwurf,
   veraltet oder fehlt) / Ohne Audio (eine aktive Sprache ist nicht erzeugt) und einmal der
   Hinweis zu Tags wie `[pause]`.
4. **Abnehmen und Erzeugen**: Karte **Entwuerfe abnehmen** (`approve-drafts`: zaehlen, dann
   bestaetigen) und Karte **Erzeugen**: "Plan berechnen" -> Anzahl, Zeichen, Dauer, Kosten
   (oder "kein Preis hinterlegt"), Probleme (fehlende Voice-ID blockiert, fehlender
   Schluessel = Hinweis "Trockenlauf") -> "Bestaetigen und erzeugen" (aktiv wenn `ready`,
   sendet Token) -> Ergebnis oder die 409-Meldung (Trockenlauf).
5. **Clips**: je Clip eine Zeile mit Titel, Sprache, Kennzeichen verwaist und Anhoeren; Text,
   Stimme, Modell, Einstellungen, Hash (gekuerzt, Kopieren) und Datum unter "Details";
   Knopf "Verwaiste aufraeumen" (Vorschau-Anzahl, dann POST, Toast).

Kapitel-Detail: neue Karte "Sprechtext" (`ChapterSpeechCard.vue`) mit DE/EN, Status-Chip,
Abnehmen, Anhoeren, Hinweis bei `stale` ("Kapitel nach der Abnahme geaendert"), Zeichen und
Dauer. Laedt `?kind=chapter&chapter=<id>`, legt beim ersten Tippen per POST an. Uebersicht:
Hinweis mit Anzahl `stale` und `draft` aus `summary` (nur wenn > 0).

Anhoeren im Admin: ein `HTMLAudioElement` pro Seite, nur auf Klick.

## 7. Radio

### Ports (`frontend/src/radio/player/ports.ts`)

```ts
export type SpeechCue =
  | { kind: "station"; id: StationId }
  | { kind: "episode"; id: number; intro: boolean }
  | { kind: "outro" };

export interface SpeechPort {
  say(line: string, lang: "de" | "en", cue?: SpeechCue): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
  /** True when say() can make sound now (audio on, a clip in this language, sound on). */
  active?(): boolean;
}
```

`noopSpeech` bleibt unveraendert gueltig (kein `active` = false).

### Maschine und Controller

- `core/machine.ts`: neuer Effekt `{ type: "speechOutro" }`, in `show()` im End-Zweig nach
  `speechStop`, nur wenn `s.mode === "time" && s.auto && s.speech`. Sonst keine Aenderung.
- `core/controller.ts`: baut bei `speechSay` den Cue aus dem aktuellen Zustand:
  `item = state.seq[effect.index]`; Modus `cv` -> `{kind: "station", id}`; Modus `time` ->
  `{kind: "episode", id: Number(item.id), intro}`. `intro` ist `true` beim ersten
  `speechSay` im Modus `time` nach einem `OPEN` (Flag im Controller, gesetzt bei jedem
  verarbeiteten `OPEN` mit `mode: "time"`, geloescht beim ersten Episoden-Cue).
  `speechOutro` -> `void speech.say("", lang, { kind: "outro" })` (kein `SPEECH_DONE`).
  Keine gesprochene Folgen-Nummer.
- `stores/player.ts`: `begin()` und `tuneAndBegin()` setzen im `OPEN`-Event
  `speech: port.active?.() === true` (Port = `deps.speech ?? noopSpeech`).

### Clip-Adapter (`frontend/src/radio/audio/clipSpeech.ts`)

```ts
export interface ClipSpeechDeps {
  audio: () => RadioAudio | null;
  soundOn: () => boolean;      // useRadioSoundStore().on
  gesture: () => boolean;      // useRadioSoundStore().gesture
  introKey: () => AudioIntroKey; // aktiver Filter, siehe unten
  createAudio?: () => HTMLAudioElement; // Test-Naht, Vorgabe () => new Audio()
}
export function createClipSpeech(deps: ClipSpeechDeps): SpeechPort;
export function clipUrl(audio: RadioAudio, cue: SpeechCue, lang: AudioLang, introKey: AudioIntroKey): string | null;
```

- Zuordnung `clipUrl`: station -> `stations[id][lang]`; episode -> `chapters[String(id)][lang]`;
  outro -> `outro[lang]`; Intro -> `intro[introKey][lang]`, sonst `intro.all[lang]`.
- `introKey` in `RadioView` ohne Import des Zeitreise-Stores (eigener Chunk): Lanes der
  Episoden in `player.state.seq` (ids ueber `model.episodes`); genau eine Lane und das Modell
  hat mehr als eine -> diese Lane, sonst `"all"`. Das entspricht dem Einzelfilter der Chips.
- `say`: ohne Audio, Schalter des Cues aus (`cueOn`: Station -> `show`, Folge/Outro ->
  `timetravel`), Ton aus, ohne Geste oder ohne URL -> sofort aufgeloest,
  kein Audio-Element. Sonst ein einziges, lazy erzeugtes Element (`preload = "none"`), kein
  Autoplay vor der ersten Geste. Bei `intro: true` zuerst das Intro, dann der Episoden-Clip;
  aufgeloest nach `ended` oder `error` (auch bei abgelehntem `play()`).
- `stop()` haelt an, leert `src` und loest das offene `say` auf; `pause()`/`resume()` wirken
  auf das Element. Ein neues `say` beendet das vorherige zuerst.
- `active()`: Ton an und mindestens eine URL eines eingeschalteten Teils in der aktuellen Sprache.
- `RadioView.vue`: `provide(SPEECH_KEY, clipSpeech)` mit einem stabilen Adapter; ohne Audio
  (`audio` null, aus oder ohne Clips) verhaelt er sich exakt wie `noopSpeech`. Ein `watch`
  auf `sound.on`: aus -> `clipSpeech.stop()`.
- Daten: `radio/api.ts` uebernimmt `cv.audio ?? null` in `RadioData.audio`; der Store
  `useRadioChaptersStore` stellt `audio` (Ref `RadioAudio | null`) bereit.

## 8. Dateien und Zustaendigkeit

| Agent | Dateien (exklusiv) |
|---|---|
| Backend | alles unter `backend/` (u. a. `apps/cv/models.py`, `migrations/0037_audio.py`, `0038_privacy_audio.py`, neues Paket `apps/cv/audio/`, `media_access.py`, `serializers.py`, `views.py`, `urls.py`, `admin.py`, `management/commands/{speech_texts_export,speech_texts_import,audio_generate}.py`, `config/settings/base.py`, `apps/cv/tests/test_audio_*.py`, `factories.py`); `frontend/src/api/schema.json` und `frontend/src/api/generated.d.ts` (nur per `npm run gen:schema && npm run gen:api`); `docs/erd.md`, `docs/architecture.md` (Abschnitt Audio, Umgebungsvariablen `ELEVENLABS_API_KEY`, `ELEVENLABS_PRICE_PER_1K_CHARS`, `ELEVENLABS_PRICE_CURRENCY`) |
| Admin-Frontend | `frontend/src/api/admin/audio.ts` (neu, Typen aus Abschnitt 5 handgeschrieben + `audioApi`), `frontend/src/views/admin/audio/**` (neu), `frontend/src/views/admin/chapters/ChapterSpeechCard.vue` (neu), `AdminChapterDetailView.vue`, `views/admin/chapters/locales/*`, `views/admin/overview/**`, `views/admin/AdminLayout.vue`, `views/admin/locales/{de,en}.json`, `frontend/src/router/index.ts`, `tests/unit/adminAudio*.spec.ts`, `tests/e2e/admin-audio.spec.ts` |
| Radio | `frontend/src/radio/**` (`player/ports.ts`, `core/machine.ts`, `core/controller.ts`, `stores/player.ts`, `stores/chapters.ts`, `audio/clipSpeech.ts`, `types.ts`, `api.ts`, `views/RadioView.vue`, Radio-Locales falls noetig), `tests/unit/radio*`-Specs zu Audio, `tests/e2e/radio-audio.spec.ts` |
| Integrator | dieser Vertrag (Abschnitt "Stand"), `docs/concept/plan-audio.md`, Konflikte, am Ende erneut `gen:schema`/`gen:api` und Umstellung handgeschriebener Typen auf `components["schemas"][...]`, falls gewuenscht |

Geteilte Dateien haben genau einen Besitzer: Router, Admin-Nav und globale Admin-Locales =
Admin-Frontend; `src/api/schema.json`/`generated.d.ts` = Backend; `src/api/types.ts`,
`src/api/client.ts` aendert niemand (das Radio erweitert seinen lokalen Typ `CvWithChapters`
um `audio?: RadioAudio | null`). Die Frontend-Agenten programmieren gegen die Typen dieses
Vertrags, nicht gegen `generated.d.ts`.

## 9. Tests

- **Backend** (100 % Coverage, ruff, black --check, mypy, bandit gruen): Modelle und
  Constraints; Hashes (fixe Erwartungswerte); `state` alle vier Faelle inkl. stale nach
  Kapitelaenderung und Wiederabnahme ohne Kosten; Payload `audio` null wenn aus, nur
  `generated`, Sprachen, Sichtbarkeit je Kanal (public ohne Key, key mit/ohne gueltigem Key,
  private nie oeffentlich, Admin-Endpunkt mit private); Mediendienst je Stufe und Kanal (anonym,
  Signatur, Staff, verwaist, Audio aus) inkl. Range 206/416; Admin-API Rechte (anonym 403,
  Staff ok), CRUD, Filter, Approve/Unapprove, Text-Aenderung setzt Entwurf, 409 Locking;
  Wiederholungen; Plan (Kosten mit/ohne Preis, Token); Generate (400, 409 no_api_key,
  no_voice_id, plan_changed, 502, Erfolg) nur mit gemocktem `_urlopen` und gesetztem
  `ELEVENLABS_API_KEY` per `monkeypatch.setenv`; Cleanup; Commands (Export ohne private Felder,
  Import idempotent, `--force`, Generate Trockenlauf/`--yes`); Datenschutz-Migration und
  Ausblenden bei Audio aus. Schluessel taucht in keinem Log (caplog-Pruefung).
- **Admin-Frontend**: Vitest fuer `audioApi`, Seitenlogik (Status-Chip, Plan -> Bestaetigen ->
  409-Meldung, Cleanup), Kapitel-Karte; e2e `admin-audio.spec.ts` gegen das e2e-Backend:
  Seite ueber die Navigation oeffnen, Schalter und Voice-ID (z. B. `e2eVoice`) speichern,
  Stationstext tippen und abnehmen, Plan berechnen (1 Eintrag), Erzeugen zeigt die "dry run"-Meldung (kein Schluessel), axe ohne Befund.
- **Radio**: Vitest fuer `clipUrl`, `createClipSpeech` (Fake-Audio: kein Element ohne Audio,
  Aufloesen bei ended/error/play-Ablehnung, stop/pause/resume, Ton aus, Intro vor erster
  Episode, Outro), Controller-Cue und `speechOutro` in der Maschine, `active()` im OPEN;
  e2e `radio-audio.spec.ts`: `/api/cv/` mit `audio`-Block gemockt, `window.Audio` per
  `addInitScript` durch ein Fake ersetzt (zeichnet `src` und `play` auf, feuert `ended`),
  prueft Intro + erste Episode in der Zeitreise, Stationsclip in der Sendung, kein Abspielen
  bei Ton aus und keines bei `"audio": null`.

## Stand

**Umgesetzt** (2026-12-19, Welle 1), integriert auf `feature/radio-audio` aus den Branches
`feature/radio-audio-backend`, `feature/radio-audio-admin` und `feature/radio-audio-radio`.
Kein Clip erzeugt, kein ElevenLabs-Aufruf; Welle 2 (Texte) und 3 (Erzeugung) offen.

Abweichungen und Praezisierungen gegenueber dem Text oben (bindend ab jetzt):

- **Verwaist**: ein Clip ist verwaist, wenn **kein** SpeechText mit diesem `current_hash`
  existiert. Zwei Texte mit gleichem Wortlaut (gleiche Stimme, gleiches Modell) teilen sich
  einen Clip; er wird nur einmal erzeugt und beim Aufraeumen nicht geloescht, solange ihn ein
  Text nutzt. `clip_level` gibt einem geteilten Clip die offenste Stufe der Texte, die ihn
  nutzen.
- **Wiederholungen**: "schon als `opening` gemeldet" heisst: die 4-Wort-Folge am Satzanfang
  eines Satzes, dessen 3-Wort-Anfang gemeldet wurde, wird nicht zusaetzlich als `sequence`
  gemeldet.
- **Range**: Suffix `bytes=-n` wird unterstuetzt; nicht unterstuetzte Formen (mehrere
  Bereiche, andere Einheit, `b < a`) werden ignoriert (`200`, ganze Datei), `416` nur fuer
  einen Bereich ab dem Dateiende (Review-Nachtrag, RFC 9110 Abschnitt 14.2).
- **Admin-API**: Ein PATCH darf `kind`, `chapter`, `key`, `lang` unveraendert mitsenden (nur
  ein anderer Wert -> 400). `radio_audio_langs` darf nicht leer sein (400). Sprachen werden
  sortiert gespeichert (de vor en). Zielregeln in `apps/cv/audio/rules.py` (Modell, Serializer,
  Import). Das `audio`-Feld ist auch auf `/api/admin/cv/` `null`, solange Audio aus ist.
  Person fuer Clip-Auslieferung und Datenschutz = erste veroeffentlichte Person; Admin-Endpunkte
  = erste Person nach Ordnung.
- **Schema**: neue Enums `SpeechKindEnum`, `SpeechStatusEnum`, `AudioLangEnum`, `StateEnum`,
  `RepetitionTypeEnum`, `ProblemsEnum`; die bestehenden `LangEnum`, `StatusEnum`, `TypeEnum`
  sind in `ENUM_NAME_OVERRIDES` festgehalten. `AudioClip.lang` ist `AudioLangEnum`, `settings`
  (Clip und Plan) ist im Schema eine Map auf `number | boolean`.
- **Admin-Frontend**: Die Typen in `frontend/src/api/admin/audio.ts` kommen aus
  `components["schemas"][...]` (Integrator); handgeschrieben bleiben nur die Filter
  (`SpeechTextFilter`, `AudioPlanScope`). `AudioSettings` = `Required<...>` (das Schema fuehrt
  Felder mit Vorgabe als optional). Locale-Registrierung heisst `registerAudioLocales()`.
  `unapprove` sendet `{}`, `generate` hat 120 s Timeout (gunicorn-Timeout). Bei 409 im Trockenlauf zeigt die Seite
  den uebersetzten `no_api_key`-Text, nicht `detail`. Die Wiederholungen werden einmal fuer
  beide Sprachen geladen und im Client je Sprache aufgeteilt.
- **Radio**: Das Intro-Flag wird bei `OPEN` (Modus `time`) **und** bei jedem
  `FILTER_CHANGED` waehrend offener Zeitreise gesetzt; sonst koennte nur `intro.all` je
  spielen, weil `OPEN` den Filter zuruecksetzt. `ClipSpeechDeps` hat zusaetzlich optional
  `lang` (fuer `active()`); `introUrl` und `introKeyOf` sind zusaetzliche Exporte, `clipUrl`
  ignoriert `introKey` (Intro ueber `introUrl`). `stop()` leert per `removeAttribute("src")` und
  `load()`. `reloadForMedia()` laedt auch `audio` neu (signierte Kapitel-URLs laufen ab). Der
  Radio-Typ `RadioAudio` bleibt handgeschrieben; `tests/unit/radioAudioSchema.spec.ts` prueft
  per `vue-tsc`, dass der generierte Typ passt.

- **Review-Nachtrag** (2026-12-19):
  - `text_hash` enthaelt `output_format` (ein neues Format erzeugt neue Clips).
  - `generate` laeuft unter einer Sperre (`Person.radio_audio_generating_since`, Migration
    `0039_audio_generate_lock`, veraltet nach `LOCK_STALE_SECONDS` = 180 s, jeder Eintrag
    erneuert sie): 409 `busy`. Ein Clip, den ein anderer Lauf inzwischen gespeichert hat,
    wird uebernommen, die eigene Datei geloescht. Zeitbudget und `remaining` siehe oben.
  - `clip_level` zaehlt Kapiteltexte nur der eigenen Person (wie `audio_payload`).
  - Django-Admin: `SpeechText.status`, `approved_at`, `approved_source_hash` nur lesbar, ein
    neuer Text setzt einen abgenommenen Text auf Entwurf zurueck; `AudioClip` nur lesbar,
    Sammel-Loeschen loescht auch die MP3-Dateien.
  - Migration `0038` loescht beim Zurueckrollen nur einen unveraenderten Abschnitt.
  - Radio: neues Ereignis `SPEECH_ACTIVE_CHANGED`; der Player-Store setzt `speech` neu, wenn
    sich bei offenem Player Ton-Schalter, `audio`-Block (Schluessel) oder Sprache aendern.

- **Nachtrag Entscheide** (2026-12-19, nach Welle 1):
  - Ein Schalter `radio_audio_enabled` ersetzt durch zwei: `radio_audio_show_enabled` und
    `radio_audio_timetravel_enabled` (Migration `0037` in place geaendert, nichts deployt).
    Payload: `enabled` ersetzt durch `show` und `timetravel`; `AudioSummary` ebenso.
  - Vorgabe-Modell `eleven_v3` (Audio-Tags); Stimmeinstellungen vor dem ersten Lauf pruefen.
  - Audio-Tags: Wiederholungspruefung ohne Tags, Zeichen und Kosten mit Tags.
  - Englisch wird vertont; bestehende Bibliotheksstimmen statt eigener Stimme; kein
    sichtbarer Text im Radio.

- **Nachtrag Welle 3** (2026-12-19, v1.11.0):
  - Produktion laeuft mit Modell `eleven_v4` und einer Bibliotheksstimme; die
    `DEFAULT_VOICE_SETTINGS` nimmt die API an (Hoertest DE und EN abgenommen).
  - Clip-Laenge: `AudioClip.duration_ms = round(8 * Dateigroesse * 1000 / 128000)` beim
    Speichern (`constants.clip_duration_ms`, Format `mp3_44100_128` mit konstanter Bitrate);
    Migration `0040_audio_clip_duration` fuellt bestehende Clips nach.
  - Payload: neuer Schluessel `durations` (Clip-URL -> Laenge [ms], nur bekannte Laengen).
  - Radio: `SpeechPort` hat optional `clipMs(cue, lang)`, `position()` und `seek(ms)`, `say`
    ein optionales `at` [ms]. Der Controller setzt bei `OPEN`, `FILTER_CHANGED`,
    `DATA_CHANGED` und `SPEECH_ACTIVE_CHANGED` die Dauer jedes Kapitels auf die Clip-Laenge,
    wenn ein Clip sprechen wuerde (Schalter, Ton, Geste, Laenge bekannt), sonst auf die
    Textdauer (`SeqItem.base`). Waehrend ein Clip spricht, kommen `elapsed` und `dur` aus
    `position()` (`TICK.speech`), danach wieder aus der Bildrate.
  - Spulen: Ereignis `SEEK { ms }` (Balken = `role="slider"`, Klick, Ziehen, Pfeiltasten
    +-5 s, Pos1/Ende). Laufender Clip -> Effekt `speechSeek`; schon fertiger Clip -> neues
    `speechSay` ab `at` (AUTO) oder beim naechsten Play (MANUELL); ohne Clip nur die Zeit.
  - Admin: Plan-Filter `speech_text=<id>` (Knopf "Audio erzeugen" je Eintrag, gleiche
    Bestaetigung mit Zeichen und Kosten). `SpeechText.audio = {match: current | outdated |
    none, differs: [text, voice, model, settings]}` aus dem neuesten Clip des Texts
    (`state.latest_clips`, eine Abfrage).
- **Nachtrag Welle 3b** (2026-12-19):
  - Admin: `POST /api/admin/speech-texts/approve-drafts/` (alle Entwuerfe mit Text abnehmen,
    `preview` zaehlt nur) und Audio-Seite mit Reitern und kompakten Zeilen (Abschnitt 6).
  - Startseite: "Sendung starten" zeigt `ca. N Min.` aus der Summe der Stationsdauern
    (`showDurationMs`): Clip-Laenge, wenn die Sendung spricht (Schalter `show`, Ton an,
    Laenge bekannt), sonst die Textdauer wie im Player. Vorher pauschal 9 s je Station.

Offene Punkte:
- `active()` kennt den Modus nicht: ist nur `show` an, wartet die Zeitreise trotzdem auf
  `say` (loest sofort auf, kein Ton). Kein sichtbarer Effekt, nur zur Kenntnis.

- Die Kapitel-Liste der Audio-Seite liest per `adminChapterApi.list()` nur die erste Seite,
  falls der Endpunkt je paginiert.
- Echte Wiedergabe gegen erzeugte Clips (Safari Range, Lautstaerke, Uebergaenge) erst in Welle
  3 pruefbar.
