# Radio: Datenschutzseite

Story: GitHub-Issue #118 (U4-16). Route `privacy`, Pfad `/datenschutz`, `meta.layout = "radio"` (App.vue blendet das klassische Chrome aus).

## Aufbau
- `frontend/src/radio/views/RadioPrivacyView.vue`: Seite, Radio-Tokens (`tokens.css`, `base.css`) plus `styles/privacy.css`.
- `frontend/src/radio/privacy/PrivacyHeader.vue`: Ruecklink zur Radio-Startseite (Route `home`), Sprachwahl DE/EN (Locale-Store `mycv:locale`), Hell/Dunkel (Radio-Theme-Store `mycv:radio-theme`). Kein Sound-Schalter.
- Texte: `frontend/src/radio/locales/privacy.{de,en}.json`, Namespace `radioprivacy`, registriert in `radio/privacy/i18n.ts` (`registerPrivacyMessages`).
- Inhalt: unveraendert aus der alten Seite (`privacy.*` in `src/locales`), acht Abschnitte (seit #153 zusaetzlich "Externe Links" und "Bildnachweise" mit der Liste aus `GET /api/media-credits/`). Die alte `PrivacyView.vue` ist entfernt; die alten `privacy.*`-Schluessel in `src/locales/{de,en}.json` sind jetzt ungenutzt.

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
9. Verantwortliche Stelle/Impressum: Kontakt verweist nur auf "Startseite"; keine Anschrift/Mailadresse im Text.
10. Rechte der Betroffenen (Auskunft, Berichtigung, Loeschung) nur knapp; Rechtsgrundlage nennt nur das DSG, nicht die DSGVO (Besucher aus der EU). Rechtliche Ergaenzungen sind keine Aufgabe der Entwicklung.
11. Keine externen Ressourcen: Schriften sind Systemschriften, keine CDNs/Fonts-Dienste im Code gefunden (Aussage "keine Weitergabe an Dritte" damit plausibel).
12. Seite ist als "Entwurf, kein Rechtsrat" markiert; der Hinweis bleibt, bis geprueft.
