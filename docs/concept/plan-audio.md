# Roadmap U5: Audio im CV Radio

## Vorgehen (Empfehlung: hybrid)
- Welle 1 mit ultracode in einem Durchgang: alles ohne deinen Content (Modell, Admin, API, Player, Erzeugung im Trockenlauf). Kein Audio wird erzeugt, keine Kosten. **Erledigt 2026-12-19** (Vertrag und Stand: `audio-contract.md`).
- Welle 2 iterativ mit dir: Texte. Ich schreibe Entwuerfe aus deinem CV, du nimmst in Paketen ab (Sendung, dann Beruf, Ausbildung, Hobby, Projekte, Meilensteine).
- Welle 3: Erzeugung pro Paket nach Kostenanzeige und deiner Freigabe, dann Hoertest. Release erst nach Abnahme.

## Zwingend: Audio ein/aus im Admin
- Neues Feld `Person.radio_audio_enabled` (Vorgabe aus), Schalter auf der Admin-Seite Design (oder eigene Seite "Audio").
- Aus: der Player nutzt den stummen SpeechPort, nur sichtbarer Text wie heute. Rauschen, Burst und Warp (FxPort) bleiben unveraendert und haengen nur am bestehenden Ton-Schalter.
- Ein: Sprechspur pro Folge und Station; der Ton-Schalter des Besuchers schaltet weiterhin alles stumm.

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

## Offen (deine Entscheide)
- Stimme: eigene Stimme (deine) per ElevenLabs Voice Cloning, eine Stimme fuer DE und EN (Multilingual-Modell). Instant Cloning braucht wenige Minuten saubere Aufnahme, Professional Cloning deutlich mehr und eine Bestaetigung, dass es deine Stimme ist. Plan und Kosten vor dem Start bei ElevenLabs pruefen (mein Stand, nicht verifiziert). Vorher Probeclip DE und EN, Fallback "Charlie".
- Auch Englisch vertonen oder nur Deutsch?
- Entschieden: beide, die Sendung (je Station ein Sprechtext, im Admin editierbar) und die Zeitreise-Folgen.
- Entschieden: Datenschutzseite bekommt einen Abschnitt (im Admin unter Rechtliches pflegbar): Sprechspur bei ElevenLabs erzeugt, ausgeliefert vom eigenen Server, beim Abspielen gehen keine Daten an Dritte.
