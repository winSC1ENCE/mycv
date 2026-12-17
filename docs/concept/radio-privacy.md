# Radio: Datenschutzseite

Story: GitHub-Issue #118 (U4-16). Route `privacy`, Pfad `/datenschutz`, `meta.layout = "radio"` (App.vue blendet das klassische Chrome aus).

## Aufbau
- `frontend/src/radio/views/RadioPrivacyView.vue`: Seite, Radio-Tokens (`tokens.css`, `base.css`) plus `styles/privacy.css`.
- `frontend/src/radio/privacy/PrivacyHeader.vue`: Ruecklink zur Radio-Startseite (Route `home`), Sprachwahl DE/EN (Locale-Store `mycv:locale`), Hell/Dunkel (Radio-Theme-Store `mycv:radio-theme`). Kein Sound-Schalter.
- Texte: `frontend/src/radio/locales/privacy.{de,en}.json`, Namespace `radioprivacy`, registriert in `radio/privacy/i18n.ts` (`registerPrivacyMessages`).
- Inhalt: unveraendert aus der alten Seite (`privacy.*` in `src/locales`), neun Abschnitte (seit #153 zusaetzlich "Externe Links" und "Bildnachweise" mit der Liste aus `GET /api/media-credits/`, seit #161 als letzter Abschnitt das "Impressum"). Der Vermerk "Entwurf, kein Rechtsrat" ist seit #161 entfernt (Entscheid Nicolas, 2026-12-17). Die alte `PrivacyView.vue` ist entfernt; die alten `privacy.*`-Schluessel in `src/locales/{de,en}.json` sind jetzt ungenutzt.

## Impressum (#161)
- Letzter Abschnitt der Seite (`privacy/PrivacyImprint.vue`), damit der Abschnitt "Kontakt" ("siehe Impressum am Ende dieser Seite") darauf verweist.
- Daten aus `GET /api/cv/` (anonym, `fetchCv`): Name (`full_name`), Ort (`location`), oeffentliche E-Mail (`public_email`, als `mailto:`-Link) und der Impressumstext der aktuellen Sprache. Ist er leer, wird der Text der anderen Sprache gezeigt. Nie angezeigt werden Telefon, Adresse und die private E-Mail.
- Der Text ist im Admin bei der Person pflegbar: `Person.imprint` und `imprint_de` (Klartext mit Zeilenumbruechen, max. 1000 Zeichen, Migration `cv.0029`). Links werden nur als `[Text](https://...)`, nackte http(s)-URL oder `mailto:` dargestellt (`RichText.vue`, kein `v-html`).
- Ohne Daten (Fehler oder alles leer) zeigt der Abschnitt einen neutralen Hinweis.

## Kein Layout-Sprung
Der Rahmen `.radio-root` ist fixiert, das Dokument scrollt nie. Der Text scrollt in `.pv-scroll` mit `scrollbar-gutter: stable`; die Breite aendert sich bei Sprach- oder Themenwechsel nicht (e2e: `radio-privacy.spec.ts`).

## Tests
- vitest: `tests/unit/radioPrivacyView.spec.ts`
- Playwright: `tests/e2e/radio-privacy.spec.ts` (DE/EN, Theme, Rueckweg, axe hell/dunkel, kein Dokument-Scrollbalken)

## Offen: Fusszeilen-Link
Der Link in `HomeFooter` ist Teil von U4-16 Schritt 3 und wird separat nachgezogen.

## Inhaltliche Luecken im Text (nicht ergaenzt, zur Pruefung durch Nicolas)
1. Web Audio: Der Radio-Ton (Rauschen, Tune-Burst) wird lokal im Browser erzeugt, es werden keine Audiodaten gesendet. Nicht erwaehnt. Der Sound-Schalter wird nicht gespeichert.
2. localStorage: Es werden mehr Schluessel gesetzt als der Zugangsschluessel: `mycv:access_key`, `mycv:locale`, `mycv:radio-theme` (und `mycv:theme` des klassischen Layouts). Der Text nennt nur den Zugangsschluessel.
3. Cookies: Der Satz "keine Cookies" ist fuer Besucher richtig. Das Admin-Backend nutzt Session- und `csrftoken`-Cookies (nur Login/Admin). Nicht erwaehnt.
4. Sentry: Optionales Fehler-Monitoring (`@sentry/vue`, nur wenn `VITE_SENTRY_DSN` gesetzt ist). Falls in Produktion aktiv, widerspricht es "keine Analyse-Dienste" bzw. gehoert aufgefuehrt. Zu klaeren: ist es in Produktion gesetzt?
5. Zugangsschluessel in der URL: Der Text sagt, der Schluessel werde aus der Adresszeile entfernt; er steht vorher kurz in der URL (Server-Logs/Referer vor dem Entfernen). Server-Logs-Abschnitt nennt das nicht.
6. Medien: Geschuetzte Medien werden ueber signierte, ablaufende URLs ausgeliefert (nur im Arbeitsspeicher); nicht erwaehnt.
7. Hosting: Hetzner genannt; Standort "Deutschland" und ob ein Auftragsverarbeitungsvertrag besteht, ist nicht belegt. Hinweis auf Edge/Reverse-Proxy fehlt.
8. Speicherdauer der Server-Logs: "nach kurzer Zeit" ist unbestimmt.
9. Verantwortliche Stelle/Impressum: seit #161 als Abschnitt "Impressum" (Name, Ort, oeffentliche E-Mail, frei pflegbarer Text im Admin).
10. Rechte der Betroffenen (Auskunft, Berichtigung, Loeschung) nur knapp; Rechtsgrundlage nennt nur das DSG, nicht die DSGVO (Besucher aus der EU). Rechtliche Ergaenzungen sind keine Aufgabe der Entwicklung.
11. Keine externen Ressourcen: Schriften sind Systemschriften, keine CDNs/Fonts-Dienste im Code gefunden (Aussage "keine Weitergabe an Dritte" damit plausibel).
12. Der Vermerk "Entwurf, kein Rechtsrat" wurde auf Entscheid von Nicolas entfernt (#161).
