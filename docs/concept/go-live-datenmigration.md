# Go-Live Datenmigration cvneu (Story #35)

Ziel: Auf Prod laufen die Migrationen 0018 (Chapter-Tabellen) und 0019 (Daten aus den Alt-Tabellen uebernehmen). Danach prueft `check_chapters` ohne SQL, ob alles korrekt uebernommen wurde. Jeder Schritt ist einzeln ausfuehrbar.

> Stand #174: Die Alt-Tabellen und `check_chapters` sind entfernt (Migration 0030). Dieses Dokument beschreibt den abgeschlossenen Go-Live von #35 historisch. Fuer den Deploy von 0030 gilt: vorher die Live-Datenbank sichern (Dump, Schritt 1), Details in Story #175. Betrieb und Befehle stehen im Runbook im Repo servermigration (`docs/runbook.md`), hier nur Verweise. Keine Zugangsdaten in dieser Datei.

Beteiligt: Stack `cvneu` (Projekt `cvneu-prod`, Container `cvneu-prod-db-1`, `cvneu-prod-backend-1`), Verzeichnis `/srv/cvneu`.

## Was beim Deploy passiert (belegt)

- Das Image startet nur gunicorn (`backend/Dockerfile`, Ziel `runtime`); `docker-compose.prod.yml` hat keinen Migrationsschritt im Container. Es laeuft also nicht automatisch beim Containerstart.
- Die Migration fuehrt das Deploy-Skript aus: `server/deploy/deploy-cvneu` setzt `MIGRATE=(backend python manage.py migrate)`, `deploy-lib.sh` ruft vor `up -d` `docker compose run --rm backend python manage.py migrate` auf. Reihenfolge dort: Pre-Deploy-Dump (`pg_dump -Fc`, Ablage `/srv/cvneu/pre-deploy/cvneu-pre-<tag>.dump`, per `pg_restore --list` geprueft), `pull`, Migration, `up -d`, auf `healthy` warten. Schlaegt ein Schritt fehl, setzt der automatische Rollback nur Tag und Compose zurueck, nicht die Datenbank.
- Die Migrationen 0018, 0019 und 0020 laufen damit im ersten Deploy, der dieses Release enthaelt. 0019 ist idempotent (`update_or_create` auf `legacy_model`/`legacy_id`) und rueckwaerts umkehrbar.

## Schritt 1: Dump erstellen

Vorgehen und Befehl: Runbook, Abschnitt "Deploy und Rollback" (Pre-Deploy-Dump) und "Backup und Restore". Container der DB: `cvneu-prod-db-1`. Zusaetzlich zum Pre-Deploy-Dump kann der taegliche Dump aus dem restic-Backup genommen werden.

Erwartet: Datei `/srv/cvneu/pre-deploy/cvneu-pre-<tag>.dump` bzw. Dump aus dem Backup ist nicht leer; Alter und Groesse notieren. Der Befehl fuer einen manuellen Dump vor dem Deploy ist im Runbook nicht als eigener Schritt belegt: **zu pruefen**.

## Schritt 2: Restore-Probe

Runbook, "Checkliste: Restore-Probe vor einer Datenmigration". Nie gegen die Produktions-DB, nur in den Wegwerf-Postgres `pgtest`.

Erwartet: `pg_restore` ohne Fehlermeldung, Zeilenzahlen aller Tabellen gleich wie in der laufenden DB, Medien gezaehlt, Dauer notiert, Eintrag im Restore-Test-Protokoll. Erst danach weiter.

## Schritt 3: Release deployen

Deploy wie gewohnt ueber die Pipeline (Job `deploy` in `.github/workflows/pipeline.yml`, ruft `deploy-ssh.yml` aus `ci-workflows`; Auslosung und Freigabe: **zu pruefen**, siehe Pipeline). Das Deploy-Skript fuehrt die Migrationen aus (siehe oben).

Erwartet im Deploy-Log: `Pre-Deploy-Backup: pg_dump nach ...`, `Migration: backend python manage.py migrate` mit `Applying cv.0018_chapter_models... OK`, `Applying cv.0019_chapter_data... OK`, `Applying cv.0020_media_upload_names... OK` (Wortlaut der Django-Ausgabe, genaue Zeilen **zu pruefen**), am Ende `OK, Tag <tag> aktiv`. Bei Exit 1: Rollback-Hinweise im Runbook beachten, Schritt 5.

## Schritt 4: Pruefen mit check_chapters

```
docker exec cvneu-prod-backend-1 python manage.py check_chapters
```

Nur lesend. Die Ausgabe ist eine Tabelle pro Person mit Spalten person, check, expected, found, status. Geprueft wird:

- Anzahl Kapitel je Art gegen die Alt-Tabellen (Experience = work, Education = education, TimelineEntry = milestone, Project = project) und die Hobbys gegen `cv_extras.toml`
- fehlende und verwaiste `legacy_id`
- Kapitel ohne `start` (ausser Hobby)
- Projekte ohne Slug
- Medien-Verknuepfungen (attachment aus Experience/Education, gallery aus Project) und ob die Datei jedes `ChapterMedia` auf dem Speicher liegt (`./media`)
- Zertifikate mit Verweis auf ein Kapitel, wo sie Experience oder Education haben
- Sichtbarkeit je Art gegen Entscheid 17 (work, education, hobby, milestone `public`; project `key`)

Erwartet: letzte Zeile `OK`, Exit-Code 0 (`echo $?` im Host-Shell nach `docker exec`). Bei Abweichung steht `DEVIATION: <n> check(s) failed` und der Exit-Code ist 1. Eine Abweichung bei der Sichtbarkeit kann auch von einer bewussten Aenderung im Admin kommen: Zeile ansehen, entscheiden.

Maschinenlesbar: `docker exec cvneu-prod-backend-1 python manage.py check_chapters --json` (Felder `ok`, `adopted`, `checks`).

Bei Abweichung durch fehlende Kapitel (z. B. nach neuen Alt-Eintraegen): `docker exec cvneu-prod-backend-1 python manage.py check_chapters --adopt`. Das ist der einzige Schreibzugriff, er fuehrt `adopt_legacy` aus (idempotent, ueberschreibt Felder adoptierter Kapitel mit den Werten der Alt-Tabellen, also Admin-Aenderungen an adoptierten Kapiteln gehen verloren) und prueft danach erneut. Die Ausgabe nennt `--adopt` in der ersten Zeile. Vorher Dump (Schritt 1) pruefen. Dateien auf dem Speicher repariert `--adopt` nicht: fehlende Medien aus dem restic-Backup holen (Runbook, `--include /srv/cvneu/media`).

## Schritt 5: Rueckfall

1. Nur Migration zurueck, Daten der Alt-Tabellen bleiben (sie werden nie veraendert): `docker exec cvneu-prod-backend-1 python manage.py migrate cv 0018` macht 0020 und 0019 rueckgaengig (0019 loescht adoptierte Kapitel, Medien-Zeilen und Zertifikat-Verweise; von Hand im Admin angelegte Kapitel bleiben bei 0018, gehen aber verloren, wenn man weiter auf 0017 zurueck migriert). Danach das vorherige Image-Tag ueber `deploy-dispatch` ausrollen, sonst erwartet der neue Code die Tabellen weiter (Tag-Rollback: Runbook, "Rueckfall fuer das Release von cvneu").
2. Schema und Daten komplett zurueck: Restore des Pre-Deploy-Dumps, Runbook "Rollback-Grenzen" und "Rueckfall fuer das Release von cvneu" Schritt 3. Medien werden vom Dump nicht erfasst.

Hinweis: Der Container `cvneu-prod-backend-1` nutzt `DJANGO_SETTINGS_MODULE=config.settings.prod` (im Image gesetzt); ob `docker exec` als `appuser` mit dem Bind-Mount `./media` lesen kann, ist **zu pruefen**.
