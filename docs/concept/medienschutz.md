# Medienschutz und Go-Live-Checkliste (Befund und Vorschlag)

Stand 2026-12-07, Story U4-5 (#73). Abschnitt 1 und 2 sind der Befund und Vorschlag; Abschnitt 6 beschreibt die Umsetzung (Branch `feature/media-protection`, Plan Schritt 14 vorgezogen).

## 1. Befund: Medien hinter dem Schluessel

**Ergebnis: Dateien sind ueber die direkte URL `/media/...` ohne Schluessel abrufbar, sobald die URL bekannt ist.**

Belege (Code gelesen, nicht gegen die laufende Seite getestet):

- `backend/config/settings/base.py`: `MEDIA_URL = "/media/"`, `MEDIA_ROOT = BASE_DIR / "media"`.
- `backend/config/urls.py`: `re_path(r"^media/(?P<path>.*)$", serve_media, ...)` mit `django.views.static.serve`, unbedingt (auch mit `DEBUG = False`), ohne jede Pruefung von Schluessel, Sichtbarkeit oder Sitzung.
- `infra/server/edge/snippets/cv.caddy`: `handle /media/* { reverse_proxy 127.0.0.1:8100 }`, also direkt an Django, keine Zugriffsbeschraenkung am Rand.
- `docker-compose.prod.yml`: `./media:/app/media` (Bind-Mount), alle Uploads liegen unter `uploads/%Y/%m/<Originaldateiname>` (`MediaAsset.file`, `FileField`).
- Die API blendet die URL ohne Schluessel aus (`url` leer, `serializers.py` Zeilen 86, 116, 146; Vertrag `api-chapters.md`: `attachment` und `gallery` sind `key`, ohne Schluessel `url` null). Das schuetzt nur die Auflistung, nicht die Datei selbst.

Risiko: Der Pfad ist `uploads/JJJJ/MM/<Originalname>` und damit raetselbar (Zeugnisse, `zeugnis.pdf` o. ae.). Wer eine URL kennt (Weitergabe, Browser-Verlauf, Logs, geteilter Link), braucht keinen Schluessel. Es gibt auch kein Ablaufen: ein einmal bekannter Link bleibt dauerhaft gueltig, auch nach Ablauf des Zugangsschluessels. Zusaetzlich liefert Django static `serve` selbst ohne Caching-Header-Kontrolle und ist laut Django-Doku nicht fuer Produktion gedacht (performance und Sicherheit).

Hinweis: Das Hauptfoto (`cover`, public) soll weiter ohne Schluessel gehen. Der Schutz betrifft `attachment`, `gallery` und alle Zeugnisse.

## 2. Vorschlag

Ziel: Jede Datei wird nur ausgeliefert, wenn die Sichtbarkeitsregel (eine zentrale Stelle, Plan Schritt 6) sie erlaubt. Zwei Varianten, Empfehlung A.

### Variante A (Empfehlung): geschuetzter Django-View plus X-Accel-artige Auslieferung durch Caddy

1. `/media/` aus Django entfernen und Caddy nicht mehr direkt auf Medien zeigen lassen. Neuer View `GET /api/media/<id>/?key=...` (oder Header `X-Access-Key`):
   - laedt `MediaAsset` (bzw. `ChapterMedia`), prueft ueber dieselbe QuerySet-Methode wie die API: Kapitel public (und Rolle `cover`) oder gueltiger, nicht abgelaufener Schluessel oder Staff-Sitzung.
   - sonst 404 (nicht 403, um Existenz nicht zu verraten).
2. Auslieferung der Datei: Django antwortet nur mit Header `X-Accel-Redirect`-Entsprechung. Caddy hat kein `X-Accel-Redirect`; stattdessen `forward_auth` (Caddy-Direktive) vor einem `file_server`:
   ```
   handle /media/* {
       forward_auth 127.0.0.1:8100 {
           uri /api/media-auth/
           copy_headers X-Access-Key
       }
       root * /srv/cvneu/media
       file_server
   }
   ```
   `forward_auth` fragt den Django-Endpoint `/api/media-auth/` mit dem Originalpfad (`X-Forwarded-Uri`); 2xx erlaubt, sonst wird die Antwort durchgereicht. Die Pfade bleiben, der Browser (`<img>`, PDF-Link) braucht dann den Schluessel: per Query `?key=` an der Medien-URL (die API haengt ihn beim Ausgeben an) oder per kurzlebigem Token (Variante B). Direktive und Syntax vor Einsatz gegen die Caddy-Doku pruefen (zu pruefen, nicht getestet).
3. Dateinamen beim Upload randomisieren (`upload_to` mit UUID, Originalname nur in der DB), damit Pfade nicht raetselbar sind. Bestehende Dateien einmalig migrieren.
4. Header `Cache-Control: private, no-store` fuer `key`-Medien, `Content-Disposition` und `X-Content-Type-Options: nosniff` (am Rand schon gesetzt).

### Variante B: signierte, kurzlebige URLs

- Die API gibt fuer `key`-Medien statt der Rohpfad-URL eine signierte URL aus (`django.core.signing.TimestampSigner` oder HMAC ueber Pfad plus Ablauf, z. B. 10 Minuten). Der View `/api/media/<token>/` prueft Signatur und Ablauf und streamt die Datei (`FileResponse`) oder setzt die Weiterleitung an Caddy.
- Vorteil: kein Schluessel in der Bild-URL, Links verfallen. Nachteil: URLs sind pro Abruf unterschiedlich (schlechteres Browser-Caching), Pdf-Link im Teilen kurzlebig.
- Zugangsschluessel selbst bleibt in `localStorage` und wird nur an die API gesendet.

### Tests (fuer die Umsetzung)

- Anonym: `/media/uploads/...` einer `key`-Datei liefert 404; `cover` public liefert 200.
- Mit gueltigem Schluessel 200, mit abgelaufenem 404; Staff 200.
- Schutztest je Kanal (Web anonym, Web mit Key, Admin, PDF) wie im Plan Schritt 6.
- Backup/Restore und Media-Bind-Mount unveraendert (Pfad bleibt).

Offene Frage an Nicolas: Variante A oder B? Bis zur Umsetzung sollten keine wirklich sensiblen Dateien (Zeugnisse) im neuen Stack hochgeladen werden, oder der Go-Live mit Medien im Schluessel-Bereich wartet auf diesen Punkt.

## 3. Settings-Check: ALLOWED_HOSTS, CORS, CSRF (nur gelesen)

- `backend/config/settings/prod.py`: `ALLOWED_HOSTS = env("ALLOWED_HOSTS")`, `CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[])`, `SECURE_PROXY_SSL_HEADER` auf `X-Forwarded-Proto`, `SESSION_COOKIE_SECURE` und `CSRF_COOKIE_SECURE` an.
- `base.py`: `CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS")` (Default `http://localhost:3000`), `CORS_ALLOW_CREDENTIALS = True`.
- `docker-compose.prod.yml`: alle drei sind Pflichtvariablen (`${VAR:?...}`), der Start schlaegt ohne sie fehl.

Fuer `cv.bynico.ch` muss in der `.env` des Stacks cvneu gesetzt sein (Werte hier nur als Muster, `.env` selbst wurde nicht gelesen):

| Variable | Wert |
|---|---|
| `ALLOWED_HOSTS` | `cv.bynico.ch,localhost,127.0.0.1` (ohne Schema; `localhost,127.0.0.1` sind noetig, sonst lehnt Django den Healthcheck ab, siehe infra `server/deploy/README.md`) |
| `CORS_ALLOWED_ORIGINS` | `https://cv.bynico.ch` (mit Schema, ohne Pfad). Frontend und API laufen unter derselben Origin, CORS ist dann praktisch nicht noetig, schadet aber nicht |
| `CSRF_TRUSTED_ORIGINS` | `https://cv.bynico.ch` (mit Schema) |

Die Sicherheitsfolgen: falscher `ALLOWED_HOSTS` gibt 400 (`DisallowedHost`), fehlender `CSRF_TRUSTED_ORIGINS` gibt 403 beim Admin-Login und bei Schreibzugriffen, fehlendes Schema in CORS/CSRF verhindert den Start oder wirkt nicht.

## 4. noindex: wo gesetzt, ist es konsistent?

- Caddy (`infra/server/edge/snippets/cv.caddy`): `X-Robots-Tag "noindex, nofollow"` fuer ALLE Antworten von `cv.bynico.ch`. Das ist die massgebliche Stelle.
- Backend `backend/templates/robots.txt`: `User-agent: *`, `Allow: /`, `Disallow: /admin/`, `Disallow: /api/` plus `Sitemap:`. `/robots.txt` wird von Caddy an Django durchgereicht.
- HTML: kein `<meta name="robots">` (bewusst, `frontend/index.html`).

Bewertung: Konsistent und beabsichtigt unter einer Bedingung. `robots.txt` erlaubt das Crawlen (`Allow: /`), der Header sagt noindex. Das ist richtig so: Suchmaschinen muessen die Seiten abrufen duerfen, um den Header zu sehen. Ein `Disallow: /` waere kontraproduktiv (Seite koennte trotzdem ohne Beschreibung im Index landen). Beim Freigeben genuegt es, die Zeile `X-Robots-Tag` aus `cv.caddy` zu entfernen. Kleine Unschaerfe: `robots.txt` nennt `/admin/`, der Django-Admin liegt aber unter `/django-admin/`, und die SPA-Route `/admin` lebt im Frontend. Vorschlag (nicht umgesetzt): `Disallow: /django-admin/` ergaenzen. Ausserdem enthaelt die Sitemap `ProjectSitemap`-URLs: Projekte werden `key` (Entscheid 17), die Sitemap darf diese nicht mehr listen (in Schritt 6/9 pruefen).

## 5. Go-Live-Checkliste cv.bynico.ch

1. Inhalt von Nicolas freigegeben (Content-Review, Plan Schritt 14).
2. Medienschutz (Abschnitt 2) umgesetzt oder bewusst akzeptiert; keine sensiblen Uploads davor.
3. `.env` cvneu: `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS` wie in Abschnitt 3 (auf dem Server pruefen, keine Werte in Chat oder Repo).
4. Datenschutzseite `/datenschutz` erreichbar (DE und EN), Textentwurf von Nicolas geprueft (kein Rechtsrat), Link im Footer der Startseite gesetzt (App.vue/Radio, Strang C).
5. OG-Vorschau: `og-image.png` (1200x630) durch das echte Bild ersetzen, dann Link-Vorschau testen (Messenger oder Vorschau-Tool); `og:url` ist `https://cv.bynico.ch`.
6. Pre-Deploy-Dump und Rollback-Probe (infra `docs/runbook.md`, Story #27).
7. Deploy cvneu (Tag), Health abwarten.
8. Smoke-Test nach Deploy (curl): `/api/health/` und `/api/ready/` 200; `/` 200; `/datenschutz` 200 (SPA-Fallback); `/api/cv/` ohne Schluessel ohne `key`-Inhalte; mit gueltigem Schluessel mit; `/media/` einer `key`-Datei ohne Schluessel NICHT 200 (nach Umsetzung); Login `/login` und Admin-Schreibzugriff (CSRF); `curl -I https://cv.bynico.ch/` zeigt `X-Robots-Tag: noindex, nofollow`, HSTS und Referrer-Policy; Zugangs-Link `?key=...` oeffnen: Adresszeile ohne `key`, Inhalte sichtbar.
9. Freigabe noindex: erst nach Nicolas' Okay `X-Robots-Tag` aus `cv.caddy` entfernen, Caddy neu laden, per `curl -I` pruefen, `robots.txt` und Sitemap pruefen.
10. 301 von `cv.chlous.top` auf `cv.bynico.ch`: erst nach Abbau des alten Stacks (Entscheid 17). Im Caddy-Block `cv.chlous.top` `redir https://cv.bynico.ch{uri} permanent`; vorher HSTS-Folgen bedenken (ohne `preload`, rueckholbar).
11. Doku (architecture, erd, deployment) aktuell, `/pre-pr`, Release-PR develop nach main nur mit ausdruecklicher Freigabe.

## 6. Umsetzung (Strang H)

Gewaehlt ist eine Variante B (signierte URL) in einfacher Form, ohne `forward_auth`: `/media/...` laeuft wie bisher ueber Caddy zu Django (die Caddy-Config `cv.caddy` bleibt unveraendert, keine infra-Aenderung noetig), aber die View `apps/cv/media_access.py` (`serve_protected_media`) ersetzt `django.views.static.serve`.

Stufe pro Datei (`media_level`, strengste Stufe aller Verweise gewinnt):

| Stufe | Gilt fuer |
|---|---|
| `public` | `Person.photo`, `Person.photo_funny` (Annahme: wie das Hauptfoto), `ChapterMedia` Rollen `cover` und `gallery` eines Kapitels mit `public` (Galerie seit #140) |
| `key` | `attachment`, `cover`/`gallery` eines `key`-Kapitels, jedes `ChapterMedia` mit `requires_key` (Foto einzeln auf Schluessel, #147), `Certificate.media`, Medien, die nur an `Experience`, `Education`, `Project` haengen (sobald ein Kapitel verlinkt ist, zaehlen die Alt-Eintraege nicht mehr, #140), Dateien ohne Verweis |
| `private` | Medien eines Kapitels mit `private` |

Antworten:

- Unbekannter Pfad, falscher oder fehlender Schluessel, nicht freigegebene Datei, fehlende Datei auf der Platte, unzulaessiger Pfad (`..`, absolut, NUL, Backslash, doppelte Schraegstriche): immer 404, nie 403.
- Die Datei wird nur ueber den gespeicherten `MediaAsset.file`-Namen gefunden (exakter DB-Treffer) und ueber den Storage geoeffnet; Path-Traversal ist doppelt ausgeschlossen.
- `public`: `Cache-Control: public, max-age=3600`. `key` und `private`: `Cache-Control: private, no-store`. Immer `X-Content-Type-Options: nosniff`.
- Nur GET und HEAD (sonst 405).

Schluessel fuer `<img>` und PDF-Links (kein Header moeglich), Entscheid und Alternativen:

1. **Gewaehlt: kurzlebig signierte URL** `/media/<pfad>?sig=<token>`. `sign_media_path` und `signed_media_url` nutzen `django.core.signing.TimestampSigner` (Salt `mycv.media`, an den Pfad gebunden, Gueltigkeit `MEDIA_URL_TTL`, Default 3600 s). Der Zugangsschluessel steht nicht in der URL. Der Serializer erzeugt die URL nur, wenn `access_granted` wahr ist, ohne Schluessel bleibt `url` null (Vertrag `api-chapters.md`).
2. Entfernt (Strang I, Entscheid Nicolas): der Rueckfall `?key=<Zugangsschluessel>` in der Medien-URL. `/media/...` akzeptiert nur noch `?sig=` oder eine Staff-Sitzung; der Zugangsschluessel gelangt nie in Medien-URLs, Logs oder Verlauf.
3. Staff-Sitzung (Cookie des Django-Logins) schaltet `key` und `private` frei (Admin-Vorschau).
4. Verworfen: HttpOnly-Cookie mit dem Schluessel. Wuerde einen zusaetzlichen Endpunkt und eine Frontend-Anpassung brauchen (der Schluessel liegt im Frontend in `localStorage`), gaebe aber auch beim Teilen eines Bild-Links nichts preis. Kann spaeter zusaetzlich kommen.
5. Verworfen: Caddy `forward_auth` (Abschnitt 2, Variante A): zwei Dienste pro Abruf, Syntax nicht getestet.

Nachteile: signierte URLs wechseln mit der Zeit (schlechteres Browser-Caching, bewusst `no-store`), und ein einmal ausgegebener Link gilt bis zu `MEDIA_URL_TTL` Sekunden auch nach Ablauf des Zugangsschluessels. Offen bleibt die Randomisierung der Dateinamen beim Upload (Abschnitt 2, Punkt 3, nicht Teil dieses Strangs, braucht eine Aenderung an `models.py`).

URL-Format fuer den Serializer (Strang E): `url` = `signed_media_url(asset.file.name)` aus `apps.cv.media_access` fuer alle Medien, die nur mit Schluessel sichtbar sind, wenn `access_granted` wahr ist; fuer `public` Medien (Person.photo, cover eines oeffentlichen Kapitels) die unsignierte `/media/<pfad>` (z. B. `asset.file.url`). Das Frontend hat die URL pro Antwort von `GET /api/cv/` neu zu laden und darf sie nicht dauerhaft speichern.

## 7. Fertigstellung (Strang I)

- **URLs im API:** `media_access.media_url(asset, access_granted=..., level=...)` ist die einzige Stelle. `public` (Person.photo, Person.photo_funny, cover eines `public`-Kapitels): unsignierte `/media/<pfad>`. `key`/`private` mit Zugang: signierte URL (`?sig=`); ohne Zugang `null` (Kapitel) bzw. `""` (alte Listen). Die Stufe der Kapitelmedien ergibt sich aus Rolle und Kapitel (cover eines `key`-Kapitels ist `key`); die alten Listen (`MediaAssetSerializer`) nutzen `media_level` (strengste Stufe aller Verweise). Eine Staff-Sitzung erhaelt signierte URLs (Admin-Vorschau).
- **Luecke geschlossen:** `Project.media` lieferte die URL bisher ohne Schluessel aus; jetzt wie alle `key`-Medien. Experience-, Education- und Certificate-Medien mit Schluessel waren unsigniert und damit anonym nicht abrufbar; jetzt signiert.
- **Upload-Namen:** `MediaAsset.file` nutzt `upload_to_random` (`uploads/JJJJ/MM/<uuid4><endung>`, Endung klein, Originalname nur nicht im Pfad). Es gibt nur dieses eine Datei-Feld (Zeugnisse, Fotos, Projektbilder sind alle `MediaAsset`). Migration `0020_media_upload_names` aendert nur das Feld; bestehende Dateien behalten ihren Namen.
- **Altbestaende spaeter umbenennen (nicht ausgefuehrt):** Backup von DB und `media/`; pro `MediaAsset` neuen Namen mit `upload_to_random` erzeugen, Datei im Storage verschieben (`os.replace` im selben Verzeichnis) und `file.name` in einer Transaktion setzen; Dateien vor dem DB-Commit nicht loeschen. Danach alte Links sind ungueltig (gewollt). Als Management-Command mit `--dry-run` umsetzen.
- **Rest-Risiko:** Ein Asset, das cover eines `public`-Kapitels und zugleich anderswo `key` ist, hat die Stufe `key` (strengste); die Kapitel-URL dort ist unsigniert und liefert 404. Im Admin vermeiden oder `media_level` im Serializer nutzen (kostet Queries).

## 8. Abgeleitete Dateien: Vorschau und Bildvarianten (#120)

Beim Speichern eines `MediaAsset` (Upload in Vue-Admin, Django-Admin, API) erzeugt `apps/cv/media_derive.py` neben der Datei:

- **PDF:** eine WebP-Vorschau der ersten Seite (800 px breit, `pypdfium2`, Lizenz BSD-3-Clause oder Apache-2.0), Name `<stamm>__preview.webp`.
- **Bild (PNG, JPEG, WebP, GIF):** WebP-Varianten mit 400, 800 und 1600 px Breite (nur schmaler als das Original, kein Hochskalieren, animierte GIFs ohne Varianten), Name `<stamm>__w<breite>.webp`; ausserdem `width`, `height` und `auto_fit` (`contain` bei transparentem PNG oder Seitenverhaeltnis ausserhalb 0,6 bis 2,2, sonst `cover`).
- **Unscharfe Mini-Vorschau (#147):** fuer jedes Bild ein 24 px breites, mit Gauss-Filter (Radius 2) weichgezeichnetes WebP (Qualitaet 40) als `data:`-URI in `MediaAsset.blur` (unter 2 KB, keine Datei). Sie ist die einzige oeffentliche Spur eines Fotos mit `requires_key`: so klein, dass kein Detail erkennbar ist.
- Pfade stehen in `MediaAsset.preview` und `MediaAsset.variants`. Fehler (kaputte Datei, unbekannter Typ) erzeugen keine Ableitung und brechen das Speichern nicht ab. Ersetzte oder geloeschte Originale entfernen ihre abgeleiteten Dateien (Sammel-Loeschen per QuerySet nicht, dort bleiben Waisen).

Zugriff: Eine abgeleitete Datei hat immer die Stufe des Originals (`media_level` des zugehoerigen Assets) und wird von `serve_protected_media` gefunden, indem der Name auf den Stamm zurueckgefuehrt und gegen die gespeicherten Pfade des Assets geprueft wird (ein erfundener Name ergibt 404). Die Signatur (`?sig=`) bindet an den Pfad der abgeleiteten Datei; die Signatur des Originals gilt dafuer nicht. `key`/`private`: ohne Signatur oder Staff-Sitzung 404, nie `public`. Die API (`preview_url`, `variants`) liefert URLs nur, wenn der Zugang der Stufe gewaehrt ist (`media_access.preview_url`, `variant_urls`).

Bestehende Dateien: `python manage.py generate_media_derivatives [--force]` erzeugt fehlende Vorschauen, Varianten und Mini-Vorschauen (idempotent, nach dem Deployment einmal ausfuehren; Bilder ohne `blur` werden auch ohne `--force` nachgezogen).

Fotos einzeln auf Schluessel (#147): Im Admin pro Medium "Nur mit Schluessel" (`ChapterMedia.requires_key`, Standard aus). Die Stufe wird dann `key`, auch als `cover` oder `gallery` eines oeffentlichen Kapitels: Original, Varianten und Vorschau liefern ohne Signatur 404. Ohne Schluessel liefert die API `url: null` und `blur` (die Mini-Vorschau); das Radio zeigt sie hochskaliert und nochmals per CSS weichgezeichnet mit Schloss, ein Klick fragt nach dem Schluessel. Das Frontend akzeptiert als `blur` nur eine base64-WebP-`data:`-URI unter 8000 Zeichen (`isSafeBlur`). In einem privaten Kapitel oder mit Schluessel ist `blur` null.

Gesperrte Dokumente ohne Schluessel liefern nie Inhalt: das Radio zeigt eine generierte Platzhalter-Seite (Zeilen aus der Id, nicht aus dem Dokument). Die API verraet nur, dass ein Eintrag existiert (`url: null`, bei Zertifikaten `has_file: true`).
