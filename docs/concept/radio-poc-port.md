# Radio: Port des POC (Vertraege, Entscheide, Abweichungen)

Verbindlicher Plan: `docs/concept/plan-radio-poc.md` (inkl. Abschnitte "Entscheide Nicolas" und "Kritik"). Dieses Dokument haelt die Vertraege fest, die Strang 0 (`chore/radio-poc-baseline`) liefert, und was die Straenge S1 bis S6 davon einhalten muessen. Referenz fuer Optik und Verhalten ist `design/poc/index.html` (nicht der Vue-Code).

## Entscheide (verbindlich, Nicolas, 2026-12-07)

- Palette: Salbei wie POC (Radio). Das PDF bleibt bei seiner Palette.
- Ohne Schluessel fehlen `key`-Kapitel ganz (Entscheid 17), keine gesperrten Platzhalter.
- Stack-Stufen, Sprachen (CEFR), Zusammenfassung: vorerst statisch DE/EN im Frontend. Aktualisiert 2026-12-08 (#121): Stack und Sprachen kommen aus dem Admin, der statische Stand ist nur noch Fallback (Zusammenfassung bleibt statisch). Aktualisiert 2026-12-17 (#159): der Text der ersten Station kommt aus `Person.radio_summary` / `radio_summary_de` (Admin Person, max. 400 Zeichen); leer gilt pro Sprache der statische Text.
- Lauftext: RADIO BYNICO.CH.

## Annahmen (Defaults ohne Gegenstimme, bei Widerspruch aendern)

- POC-eigene Layout-Spruenge werden behoben (0 px Verschiebung).
- Rauschen auch bei reduced motion wie im POC (Ton-Schalter, Default an, nicht persistiert).
- Datenschutz und Mail (Classic entfaellt seit #173) als kleine feste Zeile unten im Home.
- `project` auf eigener Bahn "Projekte" als Punkt am Startdatum (#138, ersetzt woodwork -> Hobby, code -> Beruf), `milestone` als Punkt auf einer eigenen Bahn "Meilensteine" (U4-17, ersetzt die Zuordnung zur zeitlich naechsten Bahn).
- Hobby ohne `start`: Punkt am Bahnende, deterministisch. Hobby mit `start` ist eine feine Linie wie Beruf und Ausbildung (leeres `end` = bis heute, U4-39, #169).
- Ueberlappende Balken einer Bahn bekommen je eine eigene Unterspur (`packTracks` in `core/mapping.ts`, greedy in Folgenreihenfolge, daher stabil). Die Zeilenhoehe bleibt konstant: die Unterspuren teilen sich die Zeile (Abstand Balkenhoehe + 1,5 px, bei vielen Spuren enger). Das Antippen nimmt die Unterspur unter dem Finger (`pickEpisode`, `trackPitch`).
- Persistenz: bestehende Keys bleiben (`mycv:radio-theme`, Sprache aus dem globalen locale-Store, `mycv:access_key`). Der POC-Key `rm-lang`/`rm-theme` wird nicht gelesen. Kein neuer Key ohne Eintrag im Datenschutzhinweis (keine Analytics).
- Entschieden (Home-Strang): `theme-color` entspricht dem Seitenhintergrund, hell `#f4f6f1`, dunkel `#131717` (POC-Code `#dfe3e9`/`#0b0c0f` und POC-index.html sind untereinander inkonsistent).
- Offen (niedrig): reduced motion; Annahme RDS statisch (abgeschnitten, kein Scroll), Signal-Jitter aus, Rausch-Burst weiter. Zu bestaetigen durch Nicolas.

## Vertraege aus Strang 0

| Datei | Inhalt |
|---|---|
| `frontend/src/radio/player/ports.ts` | `FxPort` (`onTune`, `onChapterChange({auto, quiet})`, `warpStart`, `warpStop`, `pause`, `leave`, `sigDip`), `SpeechPort` (`say`, `stop`, `pause`, `resume`), No-op-Defaults `noopFx`/`noopSpeech`, Injection-Keys `FX_KEY`/`SPEECH_KEY`. Burst gehoert in `FxPort`, Sprache in `SpeechPort`; nie doppelt ausloesen. |
| `frontend/src/radio/stations.ts` | 6 Stationen (role 90.1, stack 93.7, exp 97.3, edu 100.9, lang 103.5, contact 106.3 MHz; Skala 87.5-108.0; `pos=(f-87.5)/20.5`; hue 215/160/30/280/340/90), `formatFrequency` (DE Komma, EN Punkt). |
| `frontend/src/radio/testids.ts` | `TID`, `presetId`, `laneId`, `MEDIA_PREFIX`. Beibehalten: radio-root, radio-start, radio-hero-timeline, radio-lang, radio-theme, radio-key-open, radio-key-dialog, radio-key-notice(-close), radio-footer/privacy/classic/mail, radio-media-*, radio-timeline-live. Neu: radio-player(-close/-play/-prev/-next), radio-tl, radio-tl-lane-`<kind>`, radio-flip, radio-preset-`<id>`, radio-onair, radio-grain, radio-sound. |
| `frontend/src/radio/i18n.ts` | `registerAllRadioMessages` plus je Namespace eine Funktion. Neue Namespaces (Stubs): `radiodomain`, `radiohome`, `radioplayer`, `radiotime` in `locales/{domain,home,player,time}.{de,en}.json`. Bestehend: `radiotimeline`, `radioshell`, `radiomedia`. Jeder Strang fuellt nur seine Datei. |
| `frontend/src/radio/player/modes/{CvMode,TimeMode}.vue` | Platzhalter; werden vom Player-Strang (CV) und Zeitreise-Strang ersetzt. |

Verdrahtung provide/inject (`FX_KEY`, `SPEECH_KEY`): im Player-Overlay (S4), Implementierung `FxPort` in S2. Bis dahin gelten die No-op-Defaults.

## Dateieigentum (Praezisierung der Kritik)

Strang 0 besitzt nur die im Auftrag genannten Dateien. Nicht in S0, aber abzustimmen: `tokens.css`/`base.css` und `stores/theme.ts` (Plan-Kritik schlaegt S0 vor, Auftrag nennt sie nicht; bleiben vorerst bei S3, Aenderungen daran nur per Mini-PR), `media.{de,en}.json` bleibt bestehend (S5), `radioStores.spec` wird aufgeteilt (chapters-Teil S1, Rest S6). Medien-Rendering: S5, Schluessel-Dialog: S3.

## Mapping POC -> API

| POC (`rm.js`) | API (`api-chapters.md`) |
|---|---|
| `CH[].k = school/work/life` | `kind = education/work/hobby` |
| `from`/`to` (`YYYY-MM`, `to=present`) | `start`/`end` (ISO), `*_precision=month`, `end=null` = heute |
| Hobby-Platzhalter (`ph`, `ord`) | `kind=hobby`, `start=YYYY-01-01`, `year`-Praezision, `visibility=key` |
| `role` / `title` | `title`, `title_de` (Rolle, Abschluss, Hobby) |
| `co` / `inst` | `organisation` (leer bei Hobby und "Various") |
| `short` | `short_title`, `short_title_de` |
| `notes` | `summary` |
| `bul[]` | `details` (Markdown-Liste) |
| `PUB` Stationen, Summary | Stationen: Frontend-Konstanten; Summary: `Person.radio_summary(_de)`, Fallback statisch DE/EN (#159) |
| `CV.skills` (Stack), `CV.lang` | `skill_categories` der API (`Technology.show_in_radio`, Kategorie "Languages"), Fallback `core/profile.ts` (#121) |
| `CV.headline` | `tagline` |
| Zeitreise `hue=(i*47)%360`, `num=i+1` | im Frontend aus der Reihenfolge abgeleitet |

Mockdaten: `frontend/tests/e2e/fixtures/poc-chapters.json` (22 Kapitel aus dem POC, mit Schluessel; Hobbys sind `visibility=key`). `helpers/poc-data.ts` baut daraus die `GET /api/cv/`-Antwort: ohne Schluessel fehlen die `key`-Kapitel ganz, mit `?key=e2e-poc-key` sind alle da. Kontakt-Mail ist ein Platzhalter (`example.org`).

## Geometrie-Sollwerte (POC, gemessen, `tests/e2e/__poc__/geometry.json`)

Hauptkriterium der Visual-Abnahme; Toleranz 0.5 px. Stabile POC-Zonen (hart):

| Zone | Mobil 390x844 | Desktop 1280x800 |
|---|---|---|
| `#radio` (x, y, w, h) | 14, 66, 362, 169.9 | 94, 135.4, 1092, 177 |
| `.hero` | 14, 247.9, 176, 146.1 | 94, 330.4, 536, 132 |
| `.pc` (Preset) | h 60.6 | h 64 |
| `#segs` | h 14 | h 14 |
| `.phead` (CV) | h 64 | h 64 |
| `.phead` (Zeit) | h 82.8 | h 91.7 |
| `#tlbox` (Zeit) | h 122 | h 140 |
| `#prog` | h 41 | h 41 |
| `.pctl` | h 88 | h 88 |

Bewusst korrigierte Zonen (kein POC-Sollwert): `pcap` hat eine feste Hoehe von 3 Zeilen (line-clamp), `pbody` ist der Rest (Viewport minus die festen Zonen). Die POC-Werte (pcap 44 und 77.7 mobil, pbody 549/559/578/593) haengen von der Caption-Zeilenzahl ab und gelten nicht. Der endgueltige Pixelwert wird vom Player-Strang gemessen und hier nachgetragen. Home-Top (Freq-Breite, Sprachwechsel-Sprung) wird 0 px stabil gebaut; Bildvergleich dort mit Maske.

## Abweichungen vom POC (bewusst)

- Player-Inhalt (`.cx`) ist oben verankert statt vertikal zentriert (POC: zentriert, Titel springt um bis zu 160 px je nach Inhaltshoehe). Der Titel/Kicker jeder Station und Zeitreise-Stage steht an derselben y-Position (0 px, geprueft in `radio-layout-stability.spec.ts`); ueberlaufender Inhalt scrollt intern (`.scrolls`).
- Sprachwechsel-Sprung (+20.72 px im POC) entfaellt, Frequenz linksbuendig wie im POC mit MHz direkt daneben (MHz rueckt ab 100,0 eine Ziffer nach rechts, wie im POC), feste Caption-Hoehe, Play-Taste als Grid `1fr auto 1fr` (kein x-Sprung bei AUTO/MANUELL), `scrollbar-gutter: stable both-edges`.
- Ohne Schluessel fehlen `key`-Kapitel (POC: gesperrt sichtbar): Nummerierung, Dauer, Bahnen und "Folge i/n" weichen ohne Schluessel vom POC-Bild ab. Parity-Tests mit Schluessel.
- A11y-Ergaenzungen: Dialog-Name, `inert` bei offenem Player, Fokus-Rueckgabe, Fokus-Trap.
- Burst-Timer wird von `level(0)`/`stop` abgebrochen; Burst ist von der Sprache entkoppelt.
- Home: Schluessel-Button als weitere `.hb`-Taste oben rechts in der Tool-Gruppe (Sprache, Theme, Ton, Schluessel; Schluessel-Icon im gleichen Strich-Stil, DE/EN-aria-label, `data-testid` unveraendert), nicht mehr als 24-px-Icon in der Preset-Zeile (dort abgeschnitten, kaum sichtbar). Fusszeile mit Datenschutz-Link (Seite im Radio-Layout, #118) und Mail-Link (nur `public_email`, #117); der Link "Klassisch" entfaellt (Route bleibt). Marke "CV Radio bynico.ch" (POC: "Radio bynico.ch"), Hero auf Englisch "Time Travel Podcast" (POC: auch EN "Zeitreise Podcast"). Marke ohne Untertitel, `--accent-text`, dunkleres `.pri` und deckende Hero-Untertitel fuer WCAG AA.
- Player "Sendung starten" (CV): keine Caption `.pcap`; die Zone behaelt ihre feste Hoehe (`visibility: hidden`, 0 px Layoutverschiebung), die Live-Region fuer Screenreader bleibt. In der Zeitreise bleibt die Caption.
- Zeitreise: Kachel 2 hat immer das Dokument-Verhaeltnis. Kacheln ohne Foto/Dokument zeigen keinen Platzhalter (kein Icon, kein Label, kein Rahmen); der Platz bleibt reserviert, die Kachel ist unsichtbar und `aria-hidden` (0 px Verschiebung). Fehlgeschlagene Bilder zeigen weiter den Hinweis. Ohne Dokument-Medium zeigt Kachel 2 mit Schluessel das erste Zertifikat des Kapitels (#117). Die Sperransicht des POC entfaellt (siehe oben, ohne Schluessel fehlen key-Kapitel).
- Gesperrte Dokumente und Bilddarstellung (U4-18, #120): Ohne Schluessel zeigt Kachel 2 "Kein Empfang" (Variante B): eine generierte, stilisierte PDF-Seite (Zeilen aus der Id, nie echter Inhalt) hinter dem Radio-Rauschen (gleiches Grain-Muster wie `GrainOverlay`, statisch), Schloss und "Mit Schluessel sichtbar" in einem Chip, PDF-Badge. Die Kachel ist ein `button`; Klick/Enter oeffnet den vorhandenen Schluessel-Dialog (`provide/inject` `KEY_REQUEST_KEY`, vom `RadioView` mit `openKey`, der Dialog wird nicht dupliziert). Nach dem Entsperren "stellt die Kachel scharf": ein 550-ms-Grain ueber der echten Kachel (`tl-tune`, bei reduzierter Bewegung ohne Animation) und der Rausch-Burst (420 ms, 0.3) nur bei eingeschaltetem Ton. Eine gesperrte Kachel gibt es nur fuer Dokumente (`kind=document`, `url: null`) und Zertifikate mit Datei (`has_file`); das Cover bleibt wie bisher. Mit Schluessel zeigt ein Dokument die Vorschau der ersten Seite (`preview_url`, oben ausgerichtet) statt Icon und Text. Bilder: `fit` (auto/Fuellen/Einpassen) und Fokuspunkt pro Medium (Vue-Admin: Auswahl und Klick ins Vorschaubild; Django-Admin), `object-fit`/`object-position` und `srcset`/`sizes` in den Kacheln; Einpassen mit 8 px Rand auf weissem Grund. POC: immer `cover`, nur Originale. Tile-Rahmen und Geometrie unveraendert (0 px).
- Integration: Der Player oeffnet erst nach der Nadelfahrt (520 ms) und nachdem sein Chunk geladen ist (erster Pointer-Kontakt); der Home-Zustand folgt dem Player ueber `radioPlayer.lastStation`.
- Zeitreise-Bahnen (U4-17, #119): vier Bahnen statt drei (Beruf, Ausbildung, Hobby, neu "Meilensteine"/"Milestones"). Meilensteine sind Punkte auf der eigenen Bahn, nie Balken. Die Box bleibt gleich hoch (mobil 122 px, Desktop 140 px, 0 px Verschiebung); der Zeilenabstand ist deshalb 3/4 des POC (24 statt 32 px mobil, 28,5 statt 38 px Desktop). Die Balken sind duenne Kapseln (5 bzw. 6 px statt 22 bzw. 26 px), die anderen gedaempft (Deckkraft 0,55), die aktive Folge voll deckend und etwas dicker (`scaleY(1.8)`); Punkte 9 px statt 15 px. Im Pixelvergleich bleibt `.tlbox` maskiert (die Geometrie wird in `radio-time.spec.ts` geprueft).
- Meilenstein = Datum, kein Bereich (U4-17, #119): Stage und Caption zeigen nur das Startdatum (Genauigkeit Jahr/Monat/Tag), nie "bis heute" oder "seit ...". Backend: `Chapter.save()` setzt bei `kind=milestone` immer `end = null` und `end_precision = month`, Datenmigration `0023_clear_milestone_end` leert bestehende Enden, `Chapter.clean()` (Django-Admin) lehnt ein Ende ab. Vue-Admin: kein Ende-Feld, Beginn heisst "Datum".
- Player Grossbildschirm (U4-19, #121): ab 1200 px Breite zweispaltig pro Station (Titel/Kennzahlen links, Liste/Details rechts; Rolle 1:1, sonst 5:7), Schrift und Abstaende ueber `--cxs` (1,0 ab 1200 px, 1,3 ab 1500 px, 1,7 ab 2000 px). Die Zone `.plw` waechst nur im Show-Modus (`data-mode="cv"`) auf 1320 px (ab 1500 px) bzw. 1700 px (ab 2000 px); die Zeitreise und alles unter 1500 px (inkl. die 1280-px-Baselines von Kopf, Fortschritt, Steuerung) bleiben unveraendert. Kopf, Fortschritt, Caption und Steuerung behalten ihre festen Zonen, der Inhalt bleibt oben verankert (0 px). Mobil unveraendert. In `radio-poc-visual.spec.ts` ist keine Anpassung noetig: bei 1280 px aendert sich nur der maskierte `.pbody`.
- Stack und Sprachen aus dem Admin (U4-19, #121): `Technology.show_in_radio` (Default False, Migration `0024_technology_show_in_radio`, im Vue-Admin "Technologien" und im Django-Admin pflegbar, in der API additiv). Die Station Stack zeigt nur Technologien mit Flag aus `skill_categories` (alle Kategorien ausser "Languages"); Stufe = `Skill.level` (1-5, bei mehreren Skills die hoechste), Reihenfolge: Stufe absteigend, dann Reihenfolge wie im Admin (Kategorie, Skill, Technologie). Sprachen = Skills der Kategorie "Languages" (`name` oder `name_de` gleich "Languages", ohne Beachtung der Gross-/Kleinschreibung): Name aus `name`/`name_de`, Stufe aus `level`, CEFR abgeleitet (1 A1, 2 A2, 3 B1, 4 B2, 5 C2; die API hat kein CEFR-Feld), Kuerzel aus einer kleinen Tabelle (German DE, English EN, French FR, Italian IT, Spanish ES, sonst die ersten zwei Buchstaben). Fehlt ein Teil (kein Flag gesetzt bzw. keine Kategorie "Languages"), gilt dafuer der statische Stand aus `core/profile.ts`. Der Untertitel der Stack-Preset-Taste auf der Startseite folgt denselben Daten (die ersten drei Technologien mit der hoechsten Stufe). `skill_categories` liefert nur veroeffentlichte Kategorien, Skills und Technologien. Stufen 1 und 2 heissen "Grundlagen"/"Kenntnisse" (EN "Basics"/"Awareness"); der Skalenhinweis unter der Liste bleibt unveraendert.
- Pull-to-Refresh (#160): Auf der Startseite ist die native Aktualisierung per Wischen von oben wieder erlaubt (POC: `overscroll-behavior: none`, urspruenglich nur der Rahmen-Lock gegen Gummiband und Seitenwisch). `html`/`body`/`.app` haben jetzt `overscroll-behavior-x: none` und `-y: auto`; `useRefreshGuard` setzt `html.radio-no-refresh` (y: none), solange Player, Zeitreise oder der Schluessel-Dialog offen sind, damit Wischen und Scrollen dort nie neu laedt. Keine eigene Geste: der Rahmen `.app` ist der Scroller und kettet beim Overscroll an die Seite. Offen: manuelle Abnahme auf iOS Safari und Android Chrome (Playwright kann die Geste nicht ausloesen; `radio-pull-to-refresh.spec.ts` prueft den berechneten Stil). Falls iOS wegen `overflow: hidden` auf `html` nicht aktualisiert, folgt eine kleine eigene Geste (Schwelle ca. 70 px, `location.reload()`).
- Nicht portiert: themes.js, Palettenpopup (im POC rechts unten sichtbar, in den Baselines enthalten und beim Vergleich zu maskieren), Aqua Rosa, Display-Varianten ausser VFD, `.fx`, `A.ping`, Foto-Upload, Demoschluessel, Tonspur (SpeechPort No-op).

- Zeitreise (#136): Buehne oben verankert statt zentriert (POC zentriert); die Caption-Zone zeigt statt des Texts die Skills des Kapitels als Chips (ohne Skills leer, Platz bleibt). Links im Text: Markdown `[Text](url)` und nackte http(s)-URLs werden zu Links (nur http(s)/mailto, kein v-html).

- Zeitreise (#138): fuenf Bahnen (Beruf, Ausbildung, Hobby, Projekte, Meilensteine); Projekte haben eine eigene Bahn (statt per Subtyp auf Beruf/Hobby) und sind Punkte am Startdatum. Die Bahnbox ist eine Zeile hoeher (146 / 168.5 px statt 122 / 140 px); bei Hoehe < 720 px Zeilen 19.2 px, Box wie bisher.

- Medien (#140): Kachel 2 blaettert durch die Galerie (Pfeile, Wischen, Zaehler); Klick auf ein Bild oeffnet eine Grossansicht (natives `<dialog>`, vor/zurueck, Pfeiltasten, Wischen, Escape), AUTO pausiert solange. Galerie oeffentlicher Kapitel ist ohne Schluessel sichtbar.
- Mobile (#151): Startseite unter 520 px mit Menue-Knopf (Sprache, Hell/Dunkel, Ton, Schluessel im Panel, Escape und Tippen ausserhalb schliessen). Player unter 820 px mit kompakter Leiste (eine Fortschrittszeile, Knoepfe 44/52 px, ohne Restzeit), in der Sendung ohne leere Caption-Zone. Tippen auf den Inhalt: linkes Drittel zurueck, rechtes Drittel weiter, Mitte Pause/Play (POC: ab 35 Prozent weiter). Bahnen in der Zeitreise mit Einfachauswahl statt Mehrfachauswahl (POC `setFilter`); nochmals auf die aktive Bahn zeigt alle.
- Fotos auf Schluessel (#147): ein einzelnes Foto kann den Schluessel verlangen (`requires_key`). Ohne Schluessel zeigen Kachel 1 (Titelbild) und Kachel 2 (nach gesperrtem Dokument und oeffentlicher Galerie) eine unscharfe Mini-Vorschau mit Schloss; nicht blaetterbar, nicht zoombar, Klick fragt nach dem Schluessel.

## Baselines und Testharness

- `frontend/scripts/poc-shots.mjs` erzeugt aus `design/poc/index.html` (file://) deterministisch (Datum 2026-06-15 per `page.clock.setFixedTime`, geseedetes `Math.random`, Chromium mit `ignoreDefaultArgs: ['--hide-scrollbars']`): 1280x800 und 390x844, hell/dunkel, Home, Player Station 3, nach Weiter, Zeitreise, Filter Hobby, Weiter, Rausch-Frame (WAAPI bei 35 Prozent angehalten, nur 390 hell), Home EN, Breakpoint 899/900. Ergebnis `frontend/tests/e2e/__poc__/*.png` plus `geometry.json`. Aufruf: `node scripts/poc-shots.mjs [index.html] [Ausgabeordner]` aus `frontend/`. Danach `npx prettier --write tests/e2e/__poc__/geometry.json`.
- Die PNG werden per Median-Cut auf 256 Farben reduziert (Palette-PNG), damit alle Baselines zusammen unter 2 MB bleiben (Stand: ca. 1.1 MB). Es sind Referenzbilder; harte Pruefung ist die Geometrie. Baselines stammen von einer lokalen WSL-Umgebung und muessen fuer die CI-Schriftkonfiguration neu erzeugt werden; der Rausch-Frame wird nicht pixelweise verglichen.
- `playwright.config.ts`: Projekt `chromium-scrollbars` (nur die beiden Layout-Specs, mit sichtbaren Scrollbars), Projekt `chromium` unveraendert fuer alle anderen Specs (sichtbare Scrollbars wuerden das CLS-Budget der Alt-Seite reissen). `snapshotPathTemplate` verweist auf `__poc__`.
- `radio-layout-stability.spec.ts` (6 Viewports, hell/dunkel, Schritte aus `helpers/radio-steps.ts`) und `radio-poc-visual.spec.ts` laufen scharf (Strang `radio-poc-integrate`). `radio-layout-stability.spec.ts` misst jeden Schritt (Home, Stationen, Zeitreise, Filter, Warp, Scrub, Ende) mit 0 px; `radio-poc-visual.spec.ts` prueft die stabile POC-Geometrie hart und vergleicht die Bilder mit max 1 Prozent. Maskiert (in Soll- und Ist-Bild ausgeschlossen, Helfer `helpers/poc-compare.ts`, weil Playwright nur das Ist-Bild maskiert): `pcap`, `.rest`, `pbody`, `tlbox`; ihre Inhalte pruefen die Geometrie-Specs `radio-player` und `radio-time`. Helfer: `helpers/poc-data.ts` (Mock `/api/cv/`), `helpers/geometry.ts` (`measure`, `pageScrollState`, `makeDeterministic`).
