# Finaler Plan: CV Radio bynico.ch exakt wie POC (Basis: test-zuerst, plus reine Logik-Schicht aus architektur, plus Layout-Regeln aus treue-portierung)

## 1. Ziel
Das Vue-Radio (frontend/src/radio, live als `/`) sieht und verhaelt sich wie `design/poc/index.html`: Optik (Salbei, VFD-Radio, Heroes, Presets, Player, Zeitreise), Uebergaenge mit Rauschen visuell (Blur-Handover, Grain, Signal-Dip, Nadelfahrt) und Audio (WebAudio-Rauschen, Burst, Warp). Zusatzziel: Layout steht immer exakt am gleichen Ort. Kein Dokument-Scroll, keine Seiten-Scrollbar, 0 px Verschiebung bei Station, Modus, Sprache, Thema, Filter, Dialog, Laden.

## 2. Nicht-Ziele
- Gesprochene Tonspur (A.say, mp3, Browser-Sprachausgabe, "Podcast Nummer N" als Ton, manifest.json) kommt spaeter. Heute nur No-op-`SpeechPort`; `audioDone` konstant true. Rausch-Burst ist von der Sprache entkoppelt (im POC hing er an speak()).
- Nicht portiert: themes.js, Palettenpopup, Aqua Rosa, Display-Varianten ausser VFD, `.fx`/RM.flash, `A.ping` (im POC ungenutzt), Foto-Upload, Demoschluessel, gesperrt-sichtbare Kapitel.
- Kein Router/Hash fuer den Player (wie POC). Admin und /classic bleiben unberuehrt.

## 3. Architektur
- App-Shell statt Dokument: `html.radio-lock` (nur waehrend Radio gemountet, onMounted/onUnmounted): `height:100%; overflow:hidden; overscroll-behavior:none`. Home `.app` = fixed inset 0 (max 600px, ab 900px Grid max 1120px). Player `.pl` = eigenes fixed Overlay (z 50, translateY, .36s cubic-bezier(.2,.7,.2,1)), Home bleibt darunter pixelgleich (inert bei offenem Player). Genau ein `<main>`.
- Schichten (Vue-frei testbar): `core/` mit reinem Zustandsautomat (`reduce(state,event) -> {state,effects}`), `Clock`-Interface plus FakeClock, `durOf`, `line`, `mapping`, `timeAxis`, `format`. Pinia-Store fuehrt Effekte aus. Token-Muster gegen verspaetete Timer; alle Timer in onUnmounted geloescht.
- Ports (Vertrag): `FxPort {onTune, onChapterChange({auto,quiet}), warpStart, warpStop, pause, leave, sigDip}`, `SpeechPort {say, stop, pause, resume}` (No-op), per provide/inject mit No-op-Default.
- Kein `v-html`; POC-innerHTML wird zu Templates; Icons als SVG-Komponenten.
- Lazy: Home eager und klein; Player, Zeitreise, Audio-Engine, Grain per dynamic import beim Start. Fixture nur nicht-PROD. Keine Webfonts, keine mp3.
- Locales: je Strang eigener Namespace (domain, home, player, time, media), in Strang 0 als Stubs registriert, keine gemeinsamen Dateien.
- Theme: bestehender Store (Key mycv:radio-theme, Attribut data-radio-theme); POC-Selektoren `:root[data-theme=dark]` werden darauf umgeschrieben.

## 4. Datenabbildung (Defaults, Entscheidungen siehe Fragen)
- 6 Stationen sind Frontend-Konstanten (role 90.1, stack 93.7, exp 97.3, edu 100.9, lang 103.5, contact 106.3 MHz; Skala 87.5-108.0; pos=(f-87.5)/20.5; hue 215/160/30/280/340/90).
- role/exp/edu/contact aus `chapters` und `person` abgeleitet (Kontakt nur mailto/http-Links, nie Telefon/Adresse ohne Schluessel). stack/lang/summary: statische DE/EN-i18n-Konstanten hinter einem Interface (spaeter additives Backend-Feld). Keine Expertenbehauptung aus Heuristik.
- Zeitreise: 3 Bahnen Beruf=work, Ausbildung=education, Hobby=hobby. project woodwork -> Hobby, code -> Beruf, milestone -> Punkt in Bahn des zeitlich naechsten Kapitels (Tabelle in mapping.ts). Y0 = min(1984, min start) dynamisch, Y1 = Jahr+1, Ticks aus Y0/Y1. ord = Jahr+(Monat-1)/12; Hobby ohne start: Punkt am Bahnende, deterministisch. hue=(i*47)%360, num=i+1.
- Sichtbarkeit nach api-chapters.md: ohne Schluessel fehlen key-Kapitel ganz (Liste, "Folge i/n", Dauer, Bahnen). Schluessel-Dialog (natives dialog, submitKey mit Rollback) bleibt, Ausloeser ist ein fester 44x44-Button in den Tools. Nach Entsperren (`DATA_CHANGED`) bleibt das aktuelle Kapitel, nur Inhalt der Bahnen/pbody aendert sich, nie Rahmen.
- Medien: immer zwei gleich grosse Kacheln (aspect-ratio 4/3, ab 820px Doc 3/4): Kachel 1 cover sonst Platzhalter, Kachel 2 erstes Dokument sonst erste Galerie sonst Platzhalter. Ohne Schluessel nur cover. Signierte URLs nur im Komponentenzustand, `isSafeMediaUrl`, Fehler im selben Rahmen.
- Datum nach Praezision (year zeigt nur Jahr), Monatsnamen DE/EN, end=null = heute/present, Dauer mit vue-i18n-Plural. Kurztitel: work -> organisation, sonst title. Frequenz DE-Komma / EN-Punkt.
- Dauer: `durOf = clamp(len(line)*55+3500, 6000, 10500)` ms, line je Sprache aus Kapitelfeldern.
- Pfeil "1984 -> Jahr" als SVG-Pfeil, kein U+2192; Mittelpunkt U+00B7 erlaubt; nur ASCII-Hyphen.

## 5. Audio und Rauschen (exakt POC)
- Graph: Master Gain .9; 3-s-Loop-Pink-Noise (Kellet-Koeffizienten b0 .99765/.099, b1 .963/.2965, b2 .57/1.05, +w*.18, *.3; im Code "Quelle nicht verifiziert") -> HP 240 Hz -> LP (Start 3000) -> Gain 0 -> Master; Sinus 600 Hz -> Gain 0 -> Master.
- `level(v,bright=.5,whistle=0,wf=600)`: noiseGain v*.2 (tau .03), LP 1200+5000*bright (tau .04), whistleGain whistle*.03 (tau .04), osc wf (tau .05), alles setTargetAtTime.
- `burst(ms=420,v)`: level(v,.8,1,1500); bei ms*.5 level(v*.7,.6,1,300); bei ms level(0). v=.4 bei "Sendung starten", v=.3 bei Auto-Wechsel (nicht quiet). Burst-Timer wird von level(0)/stop abgebrochen (dokumentierte Abweichung).
- Warp (Halten Weiter/Zurueck 420 ms nur Zeitreise): level(.35,.6,0,500), Jahr alle 60 ms, Loslassen level(0) und Sprung zum Zielkapitel.
- Gating: AudioContext lazy erst nach erster pointerdown/keydown-Geste (capture). Ton-Schalter: Default an, nicht persistiert, master .9/0 (tau .05/.03). Rauschen spielt auch bei reduced-motion (POC), visuelles nicht.
- Visuell: Grain-Overlay (absolut inset 0, z 30, pointer-events none, SVG 200x200 feTurbulence fractalNoise .8, 2 Oktaven, stitch, Alpha 1.6/-.3; Dunkel invert(1)); Animation .55s ease-in-out (opacity 0 -> .5 bei 35% -> 0, background-position 0 0 -> 50px 30px -> -40px 80px), nur Auto, nicht instant/reduce. Signal: 5 Balken 4/7/10/12/15 px, Jitter alle 1300 ms 18% Pegel 4, sigDip 2 -> 5 nach 360 ms, Tune-Rampe round(p*5). `useReducedMotion` live per matchMedia.
- Handover: `.pbody.out` (opacity 0, blur 7px, scale .99, .22s ease), Tausch nach 230 ms (Token), naechster rAF `.out` weg; Auto zusaetzlich Grain, Dip, Burst. Nadelfahrt 520 ms easeInOutQuad (`p<.5?2p^2:1-(-2p+2)^2/2`) mit Token, reduce 0 ms. Loop dt-Cap 100 ms; Wechsel bei elapsed>=dur && audioDone.
- Eingabe: Tap rechts >35% weiter, Hold 260 ms Pause, Swipe horizontal >60 px oder v>.5, runter >120 px oder v>.6, Esc/Pfeile/Space nur bei offenem Player und ohne Dialog; Fokus auf Close nach 400 ms.

## 6. Layout-Regeln (gelten fuer alle Straenge)
1. Kein Dokument-Scroll; genau ein interner Scroll-Container (`.pbody.scrolls`, Messung scrollHeight>clientHeight+2, `scrollbar-gutter:stable both-edges`); Home bei Hoehe <720px scrollt intern in `.app` mit gutter, Fokus immer `preventScroll`, kein scrollIntoView.
2. Home-Boxen fix: `.top` 44px (Brand nowrap+ellipsis), Freq mono+tabular-nums feste ch-Breite, `.sname` min-width:0 ellipsis, `.rds` min-height 1.7em, ON AIR per visibility, Heroes min 104/132, Presets rows minmax(48px,1fr). Kein v-if im Fluss: Lade/Fehler als Skeleton, Notice als fixed Toast, Footer-Pflichtlinks (Datenschutz, /classic, mailto) als reservierte Zeile.
3. Player-Zonen flex:none fix: segs 14, phead 64 (Zeit 83/92), tlbox 122/140, pcap feste 3 Zeilen (line-clamp), prog 41 inkl. `.rest` von Beginn, pctl 88 als Grid `1fr auto 1fr` (Play-x springt nicht bei AUTO/MANUELL). Nur `.pbody` flexibel.
4. Bahnen-Timeline fixe Hoehe 3*rowh+22 (118/136), Balken absolut; Medienkacheln von Anfang an mit aspect-ratio.
5. Animiert wird nur transform/opacity/filter/background-position. CSS reduced-motion (base.css Z.24) plus RDS, Flip, Grain aus.
6. Bewusste POC-Korrekturen (im PR/Doku als "Abweichungen vom POC" gelistet): Sprachwechsel-Sprung, Freq-Breite, Caption-Hoehe, Play-x, Scrollbar-Breite; a11y-Ergaenzungen (Dialog-Name, inert, Fokus-Rueckgabe, Trap).

## 7. Teststrategie
- Referenz ist der POC (file://), nicht der Vue-Code. Baselines (ca. 20 PNG, 1280x800 und 390x844, hell/dunkel, DE; Home, Player Station 3, nach Weiter, Rausch-Frame bei 35%, Zeitreise, Filter Hobby, Weiter, Home EN, 899/900) werden in Strang 0 erzeugt (Vorlage /tmp/claude-1000/s/524532785510/scratchpad/shots.js, Ergebnis nach frontend/e2e/__poc__/ kopieren) mit fixem Jahr 2026, page.clock, geseedetem Math.random. Vergleich `toHaveScreenshot` maxDiffPixelRatio 0.01, Maske fuer API-Textregionen; Baselines in der CI-Umgebung erzeugen. Harte Geometrie-Assertions gegen POC-Messwerte (Mobil radio 14,66,362x169.9, hero 176x146.1, pc h60.6; Desktop radio 94,135.4,1092x177; Player segs14/phead64/pbody559/prog41/pctl88; Zeit phead83/tlbox122/pbody y205 h466) als Hauptkriterium.
- Layout-Stabilitaetstest (0 px, ungerundete getBoundingClientRect): Viewports 390x844, 390x600, 768x1024, 1280x800, 1280x600, 1920x1080; hell/dunkel; DE/EN; mit/ohne Schluessel; reduced-motion. Schritte: Sprache, Theme, Ton, Banner, Dialog (offen/falsch/richtig), Preset, Skeleton -> Daten, Player auf/zu, alle Stationen/Kapitel, Play/Pause, Filter, Scrub, Warp, Ende, Medien laden/defekte URL. Assertions: scrollHeight==clientHeight, innerWidth-clientWidth==0, feste Boxen identisch, `.cx`-Breite in `.scrolls` identisch. Chromium mit `ignoreDefaultArgs:['--hide-scrollbars']`.
- Audio: Unit mit Fake-AudioContext (Graph, levelTargets, Burst bei 0/ms/2/ms mit Fake-Timern, Mute, kein Context vor Geste, Pink-Noise geseedet); Playwright mit addInitScript-Mock von AudioContext (Burst nach Sendung starten v .4 und Auto-Wechsel v .3, Warp .35). Klang selbst: manuelle Abnahme durch Nicolas.
- Unit mit FakeClock fuer Automat (Swap 230, Dip 360, Tune 520, durOf, Token, LEAVE-Cleanup, Filterautomat, Warp-Ziele, rollTo 7 Schritte/380 ms), Mapping (Y0 1982, ohne Schluessel fehlen Kapitel, Praezision, milestone/project), DE/EN-Schluesselgleichheit je Namespace, ASCII-Dash-Grep.
- axe hell+dunkel: Home, Player cv, Player zeit, Dialog; genau ein main; CLS < 0.1; reduced-motion-Lauf; Smoke /classic und Admin.

## 8. Straenge (max. 6 parallel, in Wellen)
Alle Branches von develop, PR nach develop, Conventional Commits mit Co-Authored-By, vor PR /pre-pr, kein Push ohne Bestaetigung, kein Commit auf main/develop. Kein Strang fasst fremde Dateien an. Vertragsaenderungen nur per Mini-PR von S0.

Welle 1: S0 (klein, sofort mergen).
Welle 2 (parallel, 5 Straenge): S1 core, S2 fx-audio, S3 home, S4 player, S5 zeitreise. Strang S3-S5 bauen gegen S0-Vertraege und rote Tests; S1 liefert die Logik, bis dahin Stubs/Fixtures.
Welle 3: S6 integration (loescht Alt-Code, schaltet Tests scharf).

## 9. Merge-Reihenfolge
S0 -> S1 -> S2 -> S4 -> S3 -> S5 -> S6. Nach jedem Merge rebase der Restlichen. develop bleibt gruen, weil Alt-Komponenten und Alt-Specs bis S6 stehen bleiben (S3 importiert sie nur nicht mehr).

## 10. Rueckbau der alten Radio-Teile (ausschliesslich S6)
Loeschen: radio.css, RadioDisplay, RadioStations, RadioStationPanel, RadioTimeline, RadioFlipClock, RadioEnd, alte RadioTools, altes warp.ts-Verhalten, alter stores/timeline.ts, alte e2e radio*.spec, radioView.spec, Player/Timeline-Teile von radioStores.spec. Behalten und erweitern: api.ts, types.ts, chapters.ts, media.ts, timeline.ts (Logik), stores/chapters.ts, stores/theme.ts, useAccessKey, Schluessel-Rollback, RadioNotice-Logik. Beibehaltene testids: radio-root, radio-start, radio-hero-timeline, radio-lang, radio-theme, radio-key-open, radio-key-dialog, radio-key-notice(-close), radio-footer/privacy/classic/mail, radio-media-*, radio-timeline-live; neu: radio-player(-close/-play/-prev/-next), radio-tl, radio-tl-lane-<k>, radio-flip, radio-preset-<id>, radio-onair, radio-grain, radio-sound.

## 11. Risiken
- Bundle 135.6 kB gzip (Headroom 17.7 kB): lazy Player/Zeit/Audio; Pruefen, ob check-bundle.mjs beim Start geladene lazy Chunks mitzaehlt (sonst beschoent); Budget nie still erhoehen.
- Pixelvergleich fragil durch system-ui; Baselines in CI-Umgebung, Schwelle 1 Prozent, Geometrie als harte Messlatte.
- API-Luecken (Skills mit Level, Sprachen/CEFR, summary): statisch, Backend-Phase 2 additiv mit Drift-Check.
- POC-Sperrzustand vs Vertrag: Nummerierung/Dauer/Bahnen weichen ohne Schluessel vom POC-Bild ab; Parity-Fixture mit Schluessel nutzen.
- milestone/project und undatierte Hobbys: Annahmen siehe Abschnitt 4.
- Klassische Scrollbars headless unsichtbar; Safari <18.2 ohne scrollbar-gutter (durch festen Rahmen unkritisch).
- Body-Lock darf /classic und Admin nicht beeinflussen (Klasse, Cleanup, Test).
- Burst-Kopplung: spaeter bei Tonspur nicht doppelt ausloesen (Burst in FxPort, Sprache in SpeechPort).
- Parallele Straenge teilen nur S0-Vertraege; Aenderungen nur per Mini-PR.

## 12. Release-Schritte
1. Alle Gates auf S6: prettier, vue-tsc, eslint, vitest, Playwright e2e inkl. axe (hell/dunkel), Layout-Stabilitaet 0 px, Visual-Paritaet, reduced-motion, check-bundle <= 135.6 kB, OpenAPI-Drift, ASCII-Check, /pre-pr.
2. Nicolas-Abnahme: Screenshot-Paare POC/Vue plus Hoerprobe Rauschen (Burst, Warp).
3. Release-PR develop -> main nur auf Anweisung, Deploy ueber bestehende Pipeline mit Approval-Gate, danach Branches loeschen. Tonspur folgt als eigener Auftrag hinter SpeechPort.

## Entscheide Nicolas (2026-12-07)

- Palette: Salbei wie POC (Radio), PDF bleibt bei seiner Palette.
- Ohne Schluessel fehlen key-Kapitel ganz (Entscheid 17), keine gesperrten Platzhalter.
- Stack-Stufen, Sprachen (CEFR), Zusammenfassung: vorerst statisch DE/EN im Frontend.
- Lauftext: RADIO BYNICO.CH.
- Defaults ohne Gegenstimme: POC-eigene Layout-Spruenge werden behoben (0 px), Rauschen auch bei reduced motion wie POC (Ton-Schalter, Default an), Datenschutz/Classic/Mail als kleine feste Zeile unten im Home, project woodwork -> Hobby-Bahn, code -> Beruf, milestone als Punkt in der zeitlich naechsten Bahn.

## Kritik (einzuarbeiten vor dem Bau)

- [hoch] Stabilitaets-Messmethode: Der Plan fordert 0 px in der Vue-Version, aber die POC-eigenen Spruenge (Sprachwechsel +20.72px, Freq-Breite, pcap-Hoehe, Play-x) widersprechen dem Pixel-Visual-Vergleich gegen POC-Baselines (1 % Diff, harte POC-Messwerte wie pcap 78 mobil). Messwerte wie pbody 559 und pcap 78 gelten nur fuer eine Caption-Zeilenzahl; mit fester 3-Zeilen-pcap aendern sich pbody-Hoehen gegenueber den POC-Zahlen (pbody 549/559/578/593).
  Fix: Abnahme trennen: Geometrie-Sollwerte nur fuer die Zonen, die im POC stabil sind (segs, phead, prog, pctl, tlbox, radio, heroes). Fuer pcap/pbody/Home-Top die bewusst korrigierten Werte neu festlegen (pcap Hoehe fix, pbody = Rest) und die Baseline-Bilder mit Maske fuer diese Regionen vergleichen; Soll-Tabelle in S0 schriftlich fixieren.
- [mittel] Dateibesitz-Konflikte: radio-poc-baseline (S0) besitzt i18n.ts und alle Locale-Stubs, aber S1/S3/S4/S5 besitzen die Locale-Dateien spaeter; media.de/en.json gehoeren S5, dabei nutzt S0 die Medienkacheln. stores/theme.ts gehoert S3, wird aber von S4/S5 konsumiert. tokens.css/base.css gehoeren S3, Player/Zeit-CSS (S4/S5) haengt davon ab und Wellen-2 laeuft parallel. radioChapters/radioMedia/radioTimeline-Specs gehoeren S1, S6 loescht/passt radioStores.spec an, das S1 (stores/chapters) ebenfalls beruehrt. src/radio/player/ports.ts ist S0, aber FxPort-Implementierung in S2 und Provide in S3/S4: unklar wer provide/inject verdrahtet.
  Fix: Eigentuemer pro Datei in einer Tabelle festlegen: tokens.css/base.css und theme.ts in S0 (nicht S3); Verdrahtung provide/inject (FxPort/SpeechPort) explizit in S4 PlayerOverlay oder S3 RadioView; radioStores.spec aufteilen (chapters-Teil S1, Rest S6).
- [mittel] Visible-Parity-Luecken gegen den POC-Code: nicht erwaehnt sind (a) visibilitychange/Hintergrund-Tab (dt-Cap) und Resize-Handler fuer .scrolls, (b) Home-Heroes/Presets Texte inkl. Teaser-Formeln und Fussnote 'scale', (c) aria-label des Signals 'Signal n/5' und aria-live #live Region, (d) theme-color Meta (#dfe3e9 / #0b0c0f, im POC-Code inkonsistent zu index.html #f4f6f1), (e) html lang-Wechsel, (f) Ton-Button im Home UND im Player (#pSnd) synchron, (g) Presets 'Home zeigt letzte Station und Nadel bis Sprachwechsel; Sprachwechsel setzt RDS zurueck auf Idle', (h) Ende-Screen mit Buttons Nochmal/Zurueck, (i) Locked-Ansicht entfaellt: gleichzeitig muss Stack/Sprachen-Station Ansichten (Pips, Level-Titel) pixelgleich gebaut werden. Plan nennt diese nur pauschal ('6 Stationsansichten').
  Fix: In S4/S5 Akzeptanz eine POC-Parity-Checkliste (Element/Animation/Interaktion/Text DE+EN) aus show.js und rm.js T-Tabelle ableiten, jeden Punkt mit Test oder Screenshot verknuepfen; theme-color-Wert entscheiden.
- [mittel] Visual-Baselines: 'Rausch-Frame bei 35 %' ist mit toHaveScreenshot nicht deterministisch (feTurbulence rendert per Plattform/Subpixel; Animation, page.clock mit CSS-Animation kaum steuerbar). Zudem: Baselines werden von Strang 0 vor jeder Implementierung 'in der CI-Umgebung' erzeugt, aber die Schriftart (system-ui) in CI weicht von WSL-Lokal ab, sodass die 1 %-Schwelle nicht messbar ist; maxDiffPixelRatio 1 % verdeckt Layout-Verschiebungen von wenigen Pixeln bei Text.
  Fix: Grain-Frame per Web-Animations-API pausieren (animation.currentTime=0.35*550) und nur Overlay-Alpha/Existenz pruefen; Baselines auf eine feste Font-Konfiguration (z.B. festes Docker-Image) und Text-Regionen mit tieferem Schwellwert, Geometrie weiter per getBoundingClientRect.
- [mittel] Layout-Stabilitaet bei Schluessel-Eingabe und Laden: Dialog ist natives dialog (OK), aber Notice als Toast, Skeleton und Entsperren aendern Presets/Bahnen; Plan reserviert Slots, nennt aber nicht Verhalten der Heroes-Subtitel ('N Folgen', 'ca. N Min.') die sich bei Datenwechsel (Schluessel) in Breite/Umbruch aendern, sowie Dauer 'Noch m:ss' (Textlaenge wechselt). Auch Preset-Teaser aus API koennen umbrechen (feste Zeilenzahl/ellipsis fehlt als Regel fuer Teaser, Hero-Untertitel, .org/.when im Stage).
  Fix: Regel ergaenzen: alle datenabhaengigen Strings (Teaser, Hero-Sub, Rest-Zeit, Stage-Titel) nowrap+ellipsis oder line-clamp mit fester Hoehe; Rest-Zeit mit tabular-nums und fester Breite.
- [niedrig] Reduced-Motion: Plan sagt CSS plus useReducedMotion, aber RDS-Marquee laeuft im POC auch bei reduce (animation .001s, 1 Iteration) - Text steht dann unverschoben. Nicht spezifiziert: Nadel-Sweep, Warp-Ticks, Signal-Jitter, Sound bei reduce (Entscheidung offen), live-Umschaltung mitten im Handover (laufende Timer/Token).
  Fix: In Spec festlegen: bei reduce RDS statisch (abgeschnitten, kein Scroll), Jitter aus, Audio-Burst weiter (POC) - Entscheidung von Nicolas einholen und im Test (emulateMedia) pruefen, inkl. Wechsel zur Laufzeit.
- [mittel] Offene Produktfragen blockieren Straenge, werden aber nur als Defaults gefuehrt: Palette (Salbei vs Aqua Rosa), Schluessel-Sichtbarkeit (POC zeigt Hobby gesperrt, Vertrag versteckt), 'RADIO MISCHLER' vs 'bynico.ch', Stack/Sprachen/Summary-Quelle, Hobby ohne Datum. Es gibt keine Freigabe vor Welle 2, wodurch Nacharbeit droht.
  Fix: Vor Start von S1-S5 Entscheidungen von Nicolas einholen (kurze Liste) und in docs/concept/radio-poc-port.md als verbindlich eintragen; Defaults als Annahmen kennzeichnen.
- [mittel] Rueckbau und alte Tests: S6 loescht Dateien, die S3-S5 noch importieren koennten (warp.ts, stores/timeline.ts, RadioChapterMedia, RadioKeyDialog, RadioNotice, useAccessKey-Teile); Plan sagt 'behalten', listet aber RadioChapterMedia/KeyDialog nicht eindeutig in Eigentuemern (S5 braucht Medien-Rendering, S3 Dialog). Alte data-testids (radio-media-*, radio-key-*) und e2e radio-media.spec werden von S6 geloescht, aber die Medien-Szenarien (Fehler-URL, Gallery, Anhang, locked) muessen in neue Specs migriert werden, sonst Coverage-Verlust.
  Fix: Medien- und Key-Dialog-Komponenten explizit einem Strang zuweisen (S5 Medien, S3 Dialog) und die Szenarien aus radio-media.spec/radio-timeline.spec als Testliste in S3/S5 Akzeptanz uebernehmen; S6 loescht erst nach gruener Szenario-Matrix.
- [mittel] Bundle-Budget: check-bundle.mjs zaehlt laut Plan evtl. lazy Chunks nicht; Plan will 'inkl. beim Start geladener lazy Chunks' aber Home (VFD, Dial, Presets, Tune-Sweep, Dialog, Icons) ist eager und der POC-Umfang (ca. 10-14 kB gzip) plus neues CSS ist ungemessen. Strang S6 prueft erst am Ende, Ueberschreitung fuehrt zu Umbau spaet.
  Fix: Bundle-Messung je Strang (S3/S4/S5) als Akzeptanz mit Teilbudget (Home eager max X kB), check-bundle.mjs in S0 so erweitern, dass lazy Imports von Radio mitgezaehlt werden; Budget nicht erhoehen.
- [niedrig] Abnahmekriterium 'POC-Baselines kleiner 2 MB' und 'Coverage core > 90 %' sind messbar, aber 'Hoerprobe Rauschen' und 'exakt wie POC' fuer Audio sind es nicht; keine automatische Pruefung der Audio-Parameter ueber OfflineAudioContext (Spektrum/Pegel).
  Fix: Optional OfflineAudioContext-Test rendert burst und vergleicht RMS/Spektralzentrum mit Referenzwerten; ansonsten manuelle Abnahme als Checkliste mit Zeitpunkten (Burst 420 ms, Warp).
- [mittel] A11y-Details fehlen: Fokus-Trap/inert fuer Player, Tastaturbedienung der Lanes (role=slider, Pfeile), Fokusreihenfolge bei geschlossenem Player (visibility hidden), aria-live-Duplikate (RDS aria-hidden, pcap, live), Kontrast der VFD-Farben und Dark-Kategoriefarben (axe), Touch-Targets 44px fuer Filter-Chips (.ln) im 32px Row, Zoom/Text-Skalierung 200 % bei festen Hoehen (Abschneiden von Text, WCAG 1.4.4/1.4.10 Reflow).
  Fix: Feste Hoehen mit em/min-height und internem Scroll statt Abschneiden; axe-Szenarien um 200-%-Zoom und Tastaturpfad (Tab, Esc, Pfeile, Space) erweitern.
- [niedrig] Persistenz/Storage: POC nutzt rm-lang und rm-theme, Vue nutzt mycv:radio-theme und globalen locale-Store; Migration/Konsistenz mit /classic (Sprache) nicht definiert, auch nicht, ob rm-lang weiterhin gelesen wird (bestehende Nutzer verlieren Einstellung).
  Fix: Entscheiden und in Doku festhalten: bestehende Keys behalten; Sprache aus locale-Store; kein neuer Key ohne Eintrag in Datenschutzhinweis (keine Analytics).
