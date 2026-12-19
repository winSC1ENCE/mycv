# Roadmap U5: Audio im CV Radio

## Vorgehen (Empfehlung: hybrid)
- Welle 1 mit ultracode in einem Durchgang: alles ohne deinen Content (Modell, Admin, API, Player, Erzeugung im Trockenlauf). Kein Audio wird erzeugt, keine Kosten. **Erledigt 2026-12-19** (Vertrag und Stand: `audio-contract.md`).
- Welle 2 iterativ mit dir: Texte. Ich schreibe Entwuerfe aus deinem CV, du nimmst in Paketen ab (Sendung, dann Beruf, Ausbildung, Hobby, Projekte, Meilensteine).
- Welle 3: Erzeugung pro Paket nach Kostenanzeige und deiner Freigabe, dann Hoertest. Release erst nach Abnahme. **Sendung erzeugt und live 2026-12-19** (DE und EN, Modell `eleven_v4`, Stimme aus der Bibliothek).
- Nachgezogen nach dem ersten Hoertest (v1.11.0): Balken und Zeiten folgen der echten Clip-Laenge (ohne Clip die Textdauer), Spulen per Klick, Ziehen oder Pfeiltasten, im Admin "Audio erzeugen" je Eintrag und ein Audio-Hinweis je Eintrag (passt, veraltet mit Grund, kein Audio).

## Zwingend: Audio ein/aus im Admin (zwei Schalter)
- Zwei unabhaengige Felder auf der Admin-Seite Audio, beide Vorgabe aus: `Person.radio_audio_show_enabled` ("Sendung starten": Sprechspur der sechs Stationen) und `Person.radio_audio_timetravel_enabled` ("Zeitreise Podcast": Folgen samt Intro je Filter und Outro).
- Aus: dieser Teil bleibt stumm, seine Clips gehen nicht an Besucher. Rauschen, Burst und Warp (FxPort, Uebergangston) bleiben unveraendert und haengen nur am bestehenden Ton-Schalter.
- Ein: Sprechspur pro Folge bzw. Station; der Ton-Schalter des Besuchers schaltet weiterhin alles stumm.

## Text-Regeln (fuer Entwurf und Pruefung)
- Pro Kapitel ein in sich geschlossener Sprechtext DE und EN, ohne Bezug auf Nachbarn ("danach", "wie erwaehnt"). So funktioniert jeder Filter (nur Beruf, nur Hobby) und jede Reihenfolge.
- Keine gesprochene Ansage pro Folge: Nummer und Jahr zeigt nur die Flip-Uhr. Gesprochen wird einmal ein kurzes Intro beim Start der Zeitreise, je Filter eine Variante (alle, Beruf, Ausbildung, Hobby, Projekte, Meilensteine), und ein Outro am Ende.
- Keine Wiederholungen: Admin warnt bei gleichen Satzanfaengen und Wortfolgen ueber mehrere Kapitel (Pruefung im Backend, Test).
- Laenge: Richtwert 15 bis 30 s pro Folge, Zaehler fuer Zeichen und geschaetzte Dauer.

## Admin: Sprechtext sichtbar und editierbar
- Im Kapitel-Detail ein Abschnitt "Sprechtext" DE/EN mit Status Entwurf, Abgenommen, Erzeugt, Veraltet und Anhoeren.
- "Veraltet": Titel, Daten oder Beschreibung des Kapitels haben sich nach der Abnahme geaendert (Hash der Quelle). Hinweis in der Uebersicht.
- Je Clip sichtbar: Text, Stimme, Einstellungen, Hash, Datum. So ist nachvollziehbar, wie die Spur entstand.

## Kapitel deaktiviert oder privat
- Privat oder geloescht: die Folge faellt aus der Liste, ihr Clip wird nicht gespielt; Nummern rutschen nach, die Ansage-Clips passen dank Einzelclips.
- Nur mit Schluessel: Clip nur mit gueltigem Schluessel abrufbar (gleiche Regel wie Fotos, Test pro Kanal).
- Der Clip bleibt im Cache; wieder aktivieren kostet nichts. Aufraeumen verwaister Clips per Knopf.

## Erzeugung
- ElevenLabs, Schluessel nur aus der Umgebung, Cache nach Hash (Text, Stimme, Einstellungen), nur Geaendertes wird erzeugt.
- Vorher Anzeige: Zeichen, Clips, geschaetzte Kosten; Ausloesen nur nach Bestaetigung, Trockenlauf ohne Schluessel.

## Stories
- #44 Textkonzept, #45 Texte, #46 Erzeugung anpassen; neu U5-4 Audio-Schalter, U5-5 Player-Sprechspur, U5-6 Admin-Editor.

## Entscheide
- Entschieden (2026-12-19): Produktion nutzt `eleven_v4` (Modell-ID aus `GET /v1/models`); eine Stimme fuer DE und EN.
- Entschieden (2026-12-19): Englisch wird auch vertont (DE und EN).
- Entschieden (2026-12-19): bestehende Stimmen aus der ElevenLabs-Bibliothek statt eigener geklonter Stimme; die Voice-ID wird auf der Admin-Seite Audio eingetragen. Vorher Probeclip DE und EN.
- Entschieden (2026-12-19): Modell `eleven_v3` (Vorgabe, im Admin aenderbar), weil es Audio-Tags in eckigen Klammern versteht (`[thoughtful]`, `[short pause]`, `[chuckling]` ...). Tags sind Anweisungen, werden nicht vorgelesen, zaehlen aber als Zeichen (Kosten); die Wiederholungspruefung ignoriert sie. Stimmeinstellungen vor dem ersten Lauf gegen die ElevenLabs-Doku pruefen.
- Entschieden (2026-12-19): zwei Schalter statt einem, "Sendung starten" und "Zeitreise Podcast" (siehe oben).
- Entschieden (2026-12-19): kein sichtbarer Text zum Mitlesen im Radio, nur Audio. Tags erscheinen damit nirgends oeffentlich; Sprechtexte und Voice-ID sind nie im oeffentlichen Payload (Test).
- Entschieden: beide, die Sendung (je Station ein Sprechtext, im Admin editierbar) und die Zeitreise-Folgen.
- Entschieden: Datenschutzseite bekommt einen Abschnitt (im Admin unter Rechtliches pflegbar): Sprechspur bei ElevenLabs erzeugt, ausgeliefert vom eigenen Server, beim Abspielen gehen keine Daten an Dritte.
