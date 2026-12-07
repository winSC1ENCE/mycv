# Antworten und Entscheide zum Umbaukonzept

Quelle der Entscheide zu `umbaukonzept.md`. Neue Entscheide werden hier nummeriert eingetragen.

## Entscheide

| Nr | Thema | Entscheid | Datum |
|---|---|---|---|
| 1 | Dokumentformat | Konzept plus Entscheidungsliste (diese Datei), kein ADR-Ordner | 2026-12-04 |
| 2 | Backup des Ist-Standes | Voll: Git-Tag und Archiv-Branch, Dump und Media per restic, Image-Tags behalten, Restore-Test | 2026-12-04 |
| 3 | Reihenfolge nach der Migration | Inhaltsmodell, dann PDF-Pilot, Admin, Radio, Audio | 2026-12-04 |
| 4 | Board | Stories im Repo `mycv`, eigenes GitHub-Project | 2026-12-04 |
| 5 | Zeitpunkt | Der Umbau beginnt nach Abschluss der Serverkonsolidierung (ersetzt durch Entscheid 10) | 2026-12-04 |
| 6 | PDF | Komplett neu, Design an der Website orientiert, Einseiter zusätzlich zur erweiterten Version, Pilot in mehreren Iterationen | 2026-12-04 |
| 7 | Admin | Komplett überarbeitet, Bedienung und UI vereinheitlichen und stark vereinfachen | 2026-12-04 |
| 8 | Audio | Zusammenhängender, flüssiger, unterhaltsamer Text ohne Wiederholungen, gemeinsam mit dem vollständigen Inhalt erarbeitet | 2026-12-04 |
| 9 | Radio (Pilot) | Layout G1, Bahnen aus G3, Startseite wie G2, Name "Radio bynico.ch" (ab Entscheid 15 "CV Radio bynico.ch"), "Zeitreise Podcast", Ansage "Podcast Nummer N" nur im Automatikmodus, Manuell ohne Stimme und Rauschen | 2026-12-04 |
| 10 | Planänderung Umbau | Umbau hat Priorität 1 (Bewerbung). `cv.chlous.top` bleibt unverändert und eingefroren auf dem alten Stack (keine Updates, kein Redirect). `cv.bynico.ch` bekommt einen eigenen neuen Stack mit eigener Datenbank, bis zur Freigabe mit `noindex` | 2026-12-04 |
| 11 | Reihenfolge neu | U0 (Einfrieren, zweiter Stack), dann U2 PDF bis Sonntag 2026-12-06 (Einseiter, erweiterte Version, Zertifikate, Motivationsschreiben, alles im selben Look, auf dem heutigen Modell), danach U1 Modell, U3 Admin, U4 Radio, U5 Audio. Radio mit Moderation und Podcast kommt später | 2026-12-04 |
| 12 | Board | Project 3 "mycv Umbau" mit Milestones U0 bis U5 im Repo `mycv` | 2026-12-04 |
| 13 | PDF-Designs | Drei Designs werden umgesetzt und sind im Admin waehlbar: A Radio-Display, B Vorlage, D Frequenzskala (D entfaellt, siehe Entscheid 16). Ausrichtung ist Pflicht: alles zentriert (auch Zahlen in den Stationspunkten), Boxen mit gleicher Unterkante, gleiche Seitenraender, goldener Schnitt | 2026-12-04 |
| 14 | Zeitreise | Zeitleiste als feine Linien mit Stationspunkten, Nummer oder Buchstabe verweist auf die Station im Text (Story U4-4) | 2026-12-04 |
| 15 | Titel | Der Titel des Radios heisst **CV Radio bynico.ch** (ersetzt "Radio bynico.ch"). Der Pilot `design/poc/` wird bei der Umsetzung in Vue angepasst (U4-1) | 2026-12-04 |
| 16 | PDF-Fokus | Variante D entfaellt komplett, B bleibt nur als Einseiter. Standard ist der Einseiter, daneben die volle Version (nur Design A). Zuerst wird A optimiert. Motivationsschreiben und Zertifikate uebernehmen Konzept, Layout und Farben von A (goldener Schnitt, gleiche symmetrische Abstaende) | 2026-12-05 |
| 17 | Neues Frontend und Reihenfolge | Reihenfolge: 1. PDF-Export abschliessen (#50, #48), 2. Datenmodell Stufe 1 (Kapitel, additiv, umkehrbar), 3. neues Frontend **CV Radio bynico.ch** als Start auf cv.bynico.ch, ohne Audio, DE und EN vollstaendig, Platzhalter-Design zuerst. Admin-Optik spaeter (modern, einheitlich, Erfassen sehr einfach), noetige Felder jetzt im bestehenden Layout. Nichts wird gekuerzt: alles aus der Prod-DB und von cv.bynico.ch wird umgesetzt, Termin heute Abend (2026-12-07). Projekte (Code, Holzwerk) werden Kapitel mit Art `project` (Untertyp `code` oder `woodwork`), Sport und Kindheit folgen spaeter. Sichtbarkeit: Hauptfoto, Berufs- und Ausbildungskapitel, Hobbys oeffentlich; Projekte, Zeugnisse und alle weiteren Fotos nur mit Zugangsschluessel (`key`). Kontakt nur als Links (Telefon und Adresse nur mit Schluessel), keine Analytics, kurze Datenschutzseite, cv.chlous.top bleibt mit der alten Seite bis zum Abbau und wird dann per 301 auf cv.bynico.ch umgeleitet. noindex bleibt, bis Nicolas den Inhalt freigibt. Alles Weitere im Backlog. | 2026-12-07 |

## Offene Punkte

Jeder Punkt wartet auf Nicolas. Der Vorschlag ist nur eine Empfehlung.

| Nr | Frage | Vorschlag |
|---|---|---|
| O1 | erledigt durch Entscheid 10 und 11 | - |
| O2 | erledigt durch Entscheid 17 und `docs/erd.md`: Kapitel, `Experience`, `Education`, `TimelineEntry` und `Project` gehen darin auf | - |
| O3 | Admin-Technik: eigene Vue-Oberfläche neu aufbauen oder Django-Admin erweitern? Zuerst ein klickbarer Pilot der Bedienung? | Vue weiterführen, erst Pilot |
| O4 | Palette und Display-Look des Radios offen (Standard Aqua Rosa). Startseite: erledigt durch Entscheid 17, das Radio ist der Start auf cv.bynico.ch; Dog, Virus, Power und die alte Startseite bleiben nur auf cv.chlous.top und werden mit dem alten Stack abgebaut | Palette wie bei den PDFs |
| O5 | Umfang der Bewerbungsprofile (Auswahl und Reihenfolge pro Bewerbung, Link mit Schlüssel)? Backlog, bis dahin gilt `projects=` beim PDF-Export | Zuerst nur Auswahl von Kapiteln und Fähigkeiten |
| O6 | Bleibt WeasyPrint die PDF-Engine, wenn der Pilot dort sauber rendert? | Ja, im Pilot prüfen |
| O7 | Bleibt der PDF-Export staff-only, oder sollen Besucher mit Schlüssel den Einseiter laden dürfen? | Staff-only beibehalten |
| O8 | erledigt durch Entscheid 10: `cv.bynico.ch` ist der neue Stack, `noindex` bis zur Freigabe | - |
| O9 | erledigt durch Entscheid 17: kein Audio in der Bewerbung, Texte in DE und EN vollstaendig | - |
| O10 | erledigt durch Entscheid 17: keine Statistik, kurze Datenschutzseite | - |
| O11 | Regelmässiger JSON-Export der Inhalte in ein privates Repo? | Später entscheiden |
