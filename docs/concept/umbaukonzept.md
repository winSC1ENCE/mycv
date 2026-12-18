# Umbaukonzept mycv: CV Radio bynico.ch, Inhaltsmodell, PDF, Admin, Audio

Stand: 2026-12-04. Status: **Entwurf zur Freigabe**, es ist noch nichts entschieden ausser den Punkten in `antworten.md`.
Sprache: Deutsch (Schweizer Schreibweise). Planänderung 2026-12-04 (Entscheide 10 und 11 in `antworten.md`): Der Umbau hat Priorität 1, die Reihenfolge der Phasen ist U0, U2, U1, U3, U4, U5. `cv.chlous.top` bleibt eingefroren, `cv.bynico.ch` ist der neue Stack. Serverseitig gilt das Repo `winSC1ENCE/infra`.

Konventionen:
- "Annahme" markiert alles, was nicht geprüft ist. "Offen" verweist auf einen Punkt in `antworten.md`, den Nicolas entscheidet.
- Kein Punkt aus diesem Konzept wird ohne Entscheid von Nicolas umgesetzt.
- Secrets, Zugangsschlüssel und Kundendaten gehören nie in dieses Dokument.

## 1. Ziel

Die CV-Seite soll den Inhalt sofort und gut erfassbar machen (Handy zuerst, nie Scroll im Scroll) und zusätzlich als Radio erlebbar sein. Dazu kommen:

1. **CV Radio bynico.ch** als neue Einstiegsseite mit Stationen (Sendung) und dem **Zeitreise Podcast** (Folgen, Bahnen für Beruf, Ausbildung, Hobby, Filter, Flip-Uhr, Platzhalter für Fotos und Zeugnisse). Referenz ist der Piloten-Stand in `design/poc/` (Branch `feature/radio-podcast-poc`).
2. **Neues Inhaltsmodell** als gemeinsame Quelle für Web, PDF und Audio.
3. **PDF-Export komplett neu**, Design klar an der Website orientiert, als kompakter **Einseiter** und als **erweiterte Version**.
4. **Admin-Konsole komplett überarbeitet** (Bedienung und UI sind mühsam und inkonsistent).
5. **Audiospur als zusammenhängender, flüssiger und unterhaltsamer Text** ohne Wiederholungen, gemeinsam mit dem vollständigen Inhalt erarbeitet (nicht mehr nur Vorlesen der Felder).

Nicht Teil dieses Konzepts: Serverbetrieb, Backup-Infrastruktur und CI/CD (liegen im Repo `infra`).

## 2. Ist-Zustand (aus dem Repo, nicht vom Server)

| Bereich | Stand | Quelle |
|---|---|---|
| Architektur | Vue 3 + Vite + Pinia, Django + DRF, PostgreSQL, WeasyPrint, Docker Compose, Caddy auf dem Host | `CLAUDE.md`, `docs/architecture.md` |
| Domänenmodell | `Person`, `Chapter`, `ChapterMedia`, `Skill`, `Technology`, `Certificate`, `SocialLink`, `MediaAsset`, `AccessKey` (die Tabellen `Experience`, `Education`, `Project`, `TimelineEntry` sind mit #174 entfernt) | `CLAUDE.md`, `docs/erd.md` |
| Schutz | `AccessKey` (`?key=`) schaltet sensible Felder und Zertifikats-Dateien frei, `/api/admin/cv/` ist staff-only und unredigiert | `CLAUDE.md` |
| PDF | WeasyPrint, `CvPdfView` (`/api/cv/pdf/`, staff-only, DE/EN), `CertificatesPdfView`, README-Export, CSS in `backend/templates/exports/` | `backend/apps/exports/` |
| Admin | 14 Vue-Ansichten unter `frontend/src/views/admin/` mit gemeinsamem `admin-shared.css`, eine Ansicht pro Entität | Repo |
| Audio | Nur im Design-Pilot (`design/poc/`): Kapitel-Clips (28 mp3, nur Deutsch, ElevenLabs "Charlie"), Ansage "Podcast Nummer N" fehlt noch als Clip (Browser-Stimme als Fallback) | `design/poc/audio/` |
| Qualität | 100 Prozent Backend-Coverage, ruff, black, mypy strict, bandit, safety, eslint, prettier, vitest, Playwright, pre-commit | `CLAUDE.md` |
| Themen | Normal, Dog, Virus, Power (pro Person ein aktives "funny theme"); mit #173 aus dem Frontend entfernt (Backend-Feld `active_funny_theme` bleibt vorerst bestehen) | `CLAUDE.md` |

Annahme: Zustand und Phasenstand der Serverkonsolidierung (Phase 1 mycv-Pilot ff.) sind hier nicht verifiziert. Laut `infra` ist Phase 0 am 2026-12-02 abgeschlossen. Offen: O1.

## 3. Phasen

Reihenfolge nach Entscheid 3 (Inhaltsmodell zuerst). Jede Phase endet mit lauffähigem Stand, Doku und Tests (`/pre-pr`, 100 Prozent Coverage im Backend).

### Phase 0: Backup des heutigen Stands (vor jedem Umbau)

Der aktuelle Stand wird als Rückfallpunkt gesichert (Entscheid 2).

1. Git: Tag `v1-pre-umbau` und Branch `archive/pre-umbau` auf dem aktuellen `main`. Der Push von Tag und Branch braucht eine ausdrückliche Bestätigung.
2. Daten: Postgres-Dump und Media (Bind-Mount unter `/srv/mycv/`) per bestehendem restic-Backup auf die Storage Box, zusätzlich ein markierter Snapshot mit Namen "pre-umbau" (Vorgehen laut `infra/docs/runbook.md`).
3. Images: das produktive GHCR-Image-Tag (Frontend und Backend) wird festgehalten und darf nicht durch Aufräumregeln gelöscht werden (Annahme: es gibt solche Regeln, zu prüfen).
4. Restore-Test in einen Wegwerf-Container nach Runbook und Eintrag in das Restore-Test-Protokoll.
5. Rückfallanleitung: wie der Stand `v1-pre-umbau` auf dem Server wieder hergestellt wird (ein Abschnitt im Runbook).

Fertig, wenn: Tag und Branch existieren, ein Snapshot "pre-umbau" restaurierbar ist und der Restore-Test protokolliert ist.

### Phase 1: Inhaltsmodell (gemeinsame Quelle)

Ziel: Web, PDF (Einseiter und erweitert) und Audio ziehen aus denselben Daten. Inhalte werden nur einmal gepflegt.

Vorschlag (zu entscheiden, O2):
- **Kapitel** als zentrale Einheit mit Art (Beruf, Ausbildung, Hobby), Zeitraum, Titel, Kurztext, Details, Sichtbarkeit (öffentlich, mit Schlüssel, privat), Medien (Fotos, Dokumente) und Sprache (DE, EN).
- **Sprechtext** pro Kapitel und Sprache als eigenes Feld (siehe Phase 5), getrennt vom Anzeigetext.
- **Bewerbungsprofil**: Auswahl und Reihenfolge von Kapiteln, Fähigkeiten und Schwerpunkten für eine Bewerbung (zum Beispiel die Variante "METAS Data Engineer"), daraus entstehen Einseiter, erweitertes PDF und ein Link mit Zugangsschlüssel. Umfang offen (O5).
- Migrationen additiv und zweistufig (erweitern, später aufräumen), Daten per Datenmigration aus dem heutigen Modell. Zuordnung der heutigen Tabellen zum neuen Modell wird in dieser Phase im ERD (`docs/erd.md`) beschrieben.

Fertig, wenn: das Modell steht, die heutigen Daten verlustfrei übernommen sind (Zeilenzahlen und Stichproben verglichen) und die API die neuen Strukturen liefert.

### Phase 2: PDF-Pilot und PDF-Export neu

Gemeinsam in mehreren Iterationen (Muster wie beim Radio-Pilot), bevor Backend-Code entsteht.

1. **Pilot** in `design/` (HTML und CSS im Druckmodus, A4): Einseiter, angelehnt an `.rag/Nicolas_Mischler_CV_METAS_DataEngineer.pdf`, und erweiterte Variante. Design aus denselben Tokens (Farben, Schrift, Abstände) wie die Website.
2. Entscheide pro Iteration (Layout, Farben, Umfang, QR-Code, Foto, Sichtbarkeit sensibler Felder). Nichts wird allein entschieden.
3. Umsetzung im Backend (`apps/exports`): neue Templates und CSS, WeasyPrint bleibt, solange der Pilot dort sauber rendert (Annahme, Prüfpunkt im Pilot, O6).
4. Qualitätssicherung: Bildvergleichstests (PDF zu PNG gegen Referenz), Schrift-Einbettung, Seitenzahl, Lesbarkeit (Textebene), Dateigrösse.
5. Dateiname weiter `Nicolas_Mischler_CV_<LANG>.pdf`, je Variante ein Zusatz (zum Beispiel `_1S`). Sperre bleibt: staff-only, bis anders entschieden (O7).

Fertig, wenn: beide Varianten in DE und EN erzeugt werden, vom Entscheid abgenommen sind und die Tests grün sind.

### Phase 3: Admin-Konsole neu

Ausgangslage: 14 Ansichten mit je eigener Bedienung. Ziele: einheitliche Muster, weniger Klicks, mobil brauchbar.

Vorschlag (zu entscheiden, O3):
- Ein Muster für alle Entitäten: Liste mit Suche und Filter, Detail mit Autosave, Sortieren per Ziehen, Duplizieren, Entwurf und Veröffentlichen.
- DE und EN nebeneinander mit Hinweis auf fehlende Übersetzungen.
- Live-Vorschau (Web, Einseiter, Radio-Folge) und Medienbibliothek (Foto, Zeugnis zuordnen, Vorschau).
- Editor für den Sprechtext mit Zeichenzähler (Kosten), Anhören und Neu-Erzeugen.
- Vorgehen: erst ein klickbarer Pilot der Bedienung, danach Umsetzung in Vue. Technik (eigene Vue-Oberfläche weiterführen oder Django-Admin-Erweiterung) ist offen (O3).

Fertig, wenn: alle Inhalte ohne Umwege gepflegt werden können und die Bedienung vom Entscheid abgenommen ist.

### Phase 4: Frontend Radio (Pilot nach Vue)

- Basis ist `design/poc/` (Radio-Startseite, Player, Zeitreise Podcast, Stack mit Linien). Umsetzung als Vue-Komponenten mit Pinia, `vue-i18n`, getypten API-Wrappern in `src/api/` (Vorgaben aus `CLAUDE.md`).
- Der Farbschalter und die Testpaletten des Piloten sind nur zum Testen und werden nicht übernommen. Die endgültige Palette wird entschieden (O4).
- Entschieden (#75, umgesetzt mit #173): Themen Dog, Virus, Power und die bisherige Startseite `/classic` entfallen; `/classic` antwortet mit 301 auf `/`. Das KI-Avatar-Foto `Person.photo_funny` bleibt, wird aber vom Radio nicht gerendert (nur im Admin pflegbar).
- Barrierefreiheit: Tastaturbedienung, sichtbarer Text zur Audiospur, reduzierte Bewegung.
- Parallelbetrieb unter einer Test-Subdomain bis zur Umschaltung (Vorschlag, O8, Abstimmung mit `infra`).

### Phase 5: Audiospur (zusammenhängender Text)

Ziel: kein Vorlesen der Felder, sondern ein fliessender, unterhaltsamer Text ohne Wiederholungen.

1. **Textarbeit gemeinsam** mit dem vollständigen Inhalt: Dramaturgie (Einstieg, Bogen, Schluss), Ton, Länge pro Folge, Übergänge zwischen Folgen statt eigener Zwischenansagen. Nichts wird ohne Abnahme erzeugt.
2. Der Text liegt als Sprechtext pro Kapitel (Phase 1) und als Gesamtablauf der Sendung. Die Ansage "Podcast Nummer N" bleibt, andere Intros entfallen (Entscheid aus dem Pilot).
3. **Erzeugung** per ElevenLabs (Stimme "Charlie", Einstellungen aus der Stimmenwahl). Clips werden nach Textinhalt gecacht (Hash), es wird nur neu erzeugt, was sich geändert hat. Der Schlüssel kommt nur aus der Umgebung (`ELEVENLABS_API_KEY`), nie in Repo, Logs oder Chat.
4. Sprachen: heute nur Deutsch. Englisch offen (O9).
5. Kosten: Zeichenanzahl pro Lauf wird vorher angezeigt, ausgelöst wird nur nach Bestätigung.

## 4. Querschnitt

- **Qualität:** `/pre-pr` vor jedem PR (Doku, Tests, 100 Prozent Coverage Backend), Playwright für Radio-Abläufe (Auto, Manuell, Pause, Filter), Bildvergleich für PDF.
- **Datenschutz:** Zeugnisse und Kontaktdaten bleiben hinter `AccessKey`. PDF und Audio dürfen keine Felder ausgeben, die im Web geschützt sind (Test pro Ausgabekanal).
- **Branching:** `feature|fix|hotfix|chore|docs/...` ab `develop`, PR nach `develop`, danach PR nach `main` (Vorgabe).
- **Statistik (Idee, O10):** cookiefreie Zählung der gehörten Stationen und Folgen.
- **Inhalte als Code (Idee, O11):** regelmässiger JSON-Export in ein privates Repo für Nachvollziehbarkeit.

## 5. Stories (Entwurf, Board folgt nach Freigabe)

Das Board entsteht im Repo `mycv` als eigenes GitHub-Project (Entscheid 4). Titel mit Story-ID, wie im Repo `infra`.

| ID | Phase | Story |
|---|---|---|
| U0-1 | 0 | Tag `v1-pre-umbau` und Branch `archive/pre-umbau` setzen |
| U0-2 | 0 | Snapshot "pre-umbau" (Dump und Media) und Image-Tags sichern |
| U0-3 | 0 | Restore-Test und Rückfallanleitung im Runbook |
| U1-1 | 1 | Inhaltsmodell entwerfen (ERD, Zuordnung alt zu neu) |
| U1-2 | 1 | Modell und Datenmigration umsetzen, Daten vergleichen |
| U1-3 | 1 | API und Serializer für Kapitel, Sprechtext, Profile |
| U2-1 | 2 | PDF-Pilot Einseiter (Iterationen) |
| U2-2 | 2 | PDF-Pilot erweiterte Version (Iterationen) |
| U2-3 | 2 | Export im Backend umsetzen (DE, EN) |
| U2-4 | 2 | Bildvergleichstests und Schutztests |
| U3-1 | 3 | Bedienungs-Pilot Admin (klickbar) |
| U3-2 | 3 | Admin-Grundmuster (Liste, Detail, Autosave) |
| U3-3 | 3 | Admin pro Entität migrieren |
| U3-4 | 3 | Medienbibliothek und Live-Vorschau |
| U4-1 | 4 | Radio-Startseite und Player als Vue-Komponenten |
| U4-2 | 4 | Zeitreise Podcast (Bahnen, Filter, Flip-Uhr, Platzhalter) |
| U4-3 | 4 | Playwright-Tests und Barrierefreiheit |
| U5-1 | 5 | Textkonzept und Dramaturgie (gemeinsam) |
| U5-2 | 5 | Sprechtexte schreiben und abnehmen |
| U5-3 | 5 | Erzeugung mit Cache und Kostenanzeige |

## 6. Risiken

| Risiko | Gegenmassnahme |
|---|---|
| Datenverlust bei der Modellumstellung | Phase 0, additive zweistufige Migrationen, Vergleich der Zeilenzahlen, Restore-Test |
| Umbau stört die Serverkonsolidierung | Beginn erst nach Abschluss, Abstimmung mit `infra` |
| Sensible Daten in PDF oder Audio | Schutztests je Ausgabekanal, Review vor Veröffentlichung |
| Kosten der Sprachausgabe | Cache nach Hash, Kostenanzeige, Freigabe pro Lauf |
| PDF-Layout kippt unbemerkt | Bildvergleichstests |
| Umfang zu gross | Phasen einzeln abnehmen, Reihenfolge nach Entscheid 3 |

## 7. Offene Punkte

Siehe `antworten.md`, Abschnitt "Offene Punkte" (O1 bis O11). Zu jedem Punkt steht ein Vorschlag, entschieden wird er von Nicolas.
