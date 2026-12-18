# Inventar Admin: heute -> neu (U3, #37/#39)

Regel (Entscheid Nicolas 2026-12-18): Alles, was der heutige Admin kann, kommt in die neue Konsole, angepasst an das Radio-Layout. Was nicht mehr noetig ist, faellt weg. Was praktisch waere, kommt dazu.

Legende: **Behalten** (Funktion bleibt, neue Bedienung), **Zusammengelegt** (in eine andere Seite), **Entfaellt** (Vorschlag, Entscheid noetig), **Neu**.

## Seiten heute (10 Ansichten unter `frontend/src/views/admin/`)

| Heute | Inhalt heute | Neu | Status |
|---|---|---|---|
| Dashboard | PDF-Export Lebenslauf (Variante Full/Einseiter, Design A/B, Palette, Sprache, Projektauswahl, Vorschau), Export Zertifikate | **Uebersicht**: offene Punkte + Export-Karte (Lebenslauf DE/EN, Zertifikate als ein PDF, Vorschau). Export pro Bewerbung im Bewerbungs-Detail | Behalten, erweitert |
| Person | Vorname, Nachname, Titel, Tagline, Zusammenfassung, Radio-Kurztext (je DE/EN), E-Mail, Telefon, Adresse, Ort, Geburtsdatum, Zivilstand DE/EN, Slug, Impressum DE/EN, Foto, KI-Avatar, PDF-Standards (Design, Variante, Palette) | **Person**: Name und Kontakt, Texte DE/EN nebeneinander, Fotos, Links, Persoenliches (nur PDF), PDF-Standards | Behalten |
| Kapitel | Bahn, Untertyp, Titel und Kurztitel DE/EN, Organisation, Ort, Von/Bis mit Genauigkeit, laufend, Kurztext und Details DE/EN, Sichtbarkeit, veroeffentlicht, im PDF, Technologien, Website, Repository, Reihenfolge, Medien (Rolle, Fokuspunkt, Lizenz, Urheber) | **Kapitel** Liste + Detail (Ziehen zum Sortieren, Duplizieren, DE/EN nebeneinander, fehlende Uebersetzung markiert) | Behalten |
| Skills | Kategorien (Name DE/EN, Slug, veroeffentlicht) und Skills (Name DE/EN, Stufe, im PDF, Technologien) | geht in **Stack** auf: Stufe und Kategorie gehoeren zur Technologie (#158) | Entfaellt als Seite (E1) |
| Technologien | Name, Kategorie, veroeffentlicht, im Radio | **Stack**: eine Zeile pro Technologie, Stufe 1-5, Schalter Radio, Vorschau | Zusammengelegt |
| Social Links | Plattform, Bezeichnung, URL, veroeffentlicht | Abschnitt **Links** in Person (Ziehen zum Sortieren) | Zusammengelegt |
| Zugangsschluessel | Bezeichnung, Ablauf, Link kopieren, widerrufen | **Zugangslinks** (Pflichtfeld "Fuer wen?", 7/30/90 Tage, sperren/aktivieren) und direkt in der Bewerbung | Behalten |
| Readmes | Firma, README DE/EN, Version, Status, Zugangslink | **Bewerbungen** | Zusammengelegt |
| Letters | Motivationsschreiben DE/EN, Referenz | **Bewerbungen** | Zusammengelegt |
| Zertifikate | Name DE/EN, Aussteller, Datum, Beschreibung DE/EN, Kapitel, Technologien, Datei, veroeffentlicht | Karte **Zertifikate im Kapitel-Detail** (aufklappbar bearbeiten, Reihenfolge ziehen, oberstes mit Datei = Radio-Kachel). Keine eigene Seite (E6) | Zusammengelegt |

## Neu

- Uebersicht mit offenen Punkten: fehlende Uebersetzungen, leerer Radio-Stack, Bewerbung ohne Schreiben, Zertifikat ohne Datei.
- **Design** (neue Seite, #48): Farbpalette fuer Radio und Web aus den 12 Paletten (`palettes.toml`) mit Live-Vorschau; PDF-Standards (Format Lebenslauf / Einseiter klassisch / Einseiter zweispaltig, wie im Backend erlaubt; Palette "Wie Radio" oder eigene). Aus Person hierher verschoben.
- Autosave ueberall mit sichtbarem Status, "Rueckgaengig" statt Bestaetigungsdialog.
- Loeschen ueberall mit Rueckgaengig: Kapitel, Zertifikat und Datei, Medien, Fotos, Technologie, Sprache, Link, Bewerbung, Zugangslink. Abhaengige Zuordnungen werden mitgeraeumt (Technologie aus Kapiteln/Zertifikaten, Kapitel aus Bewerbungs-PDFs, Link aus Bewerbung). Zugangslinks erst nach Sperren oder Ablauf loeschbar; Bewerbung loeschen laesst den Zugangslink bestehen (Hinweis).
- DE und EN nebeneinander (Handy: Umschalter), fehlende Sprache mit Vorlage aus der anderen.
- Bewerbung als ein Buendel: README, Motivationsschreiben, Zugangslink, PDF-Export mit Kapitelauswahl.
- Duplizieren von Kapiteln (Kopie startet privat).
- **Rechtliches**: Impressum und alle Texte der Datenschutzseite DE/EN (#176).
- Zeichenzaehler bei Texten.
- Spaeter: Medienbibliothek (#40), Sprechtexte und Audio pro Kapitel (U5), Palette und PDF-Design waehlbar (#48, #50).

## Entscheide (Nicolas, 2026-12-18)

- **E1 Skills:** Die Seite Skills entfaellt. Stufe und Kategorie gehoeren zur Technologie (Stack, #158), das PDF leitet seine Skill-Liste daraus ab.
- **E2 Sichtbarkeit:** Kapitel haben nur noch die Sichtbarkeit (Oeffentlich / Mit Link / Privat), `is_published` entfaellt ("nicht veroeffentlicht" = Privat). Zertifikate und Links behalten einen Schalter "Sichtbar".
- **E3 Slug:** nicht mehr im Formular, automatisch aus dem Namen.
- **E4 Datumsgenauigkeit:** Monat als Standard, Jahr oder Tag per kleinem Umschalter je Datum (im Pilot umgesetzt).
- **E6 Zertifikate im Kapitel:** keine eigene Seite. Jedes Zertifikat gehoert zu einem Kapitel (Pflicht); Kurse ohne passendes Kapitel bekommen ein Kapitel "Weiterbildung" oder einen Meilenstein. Altbestand ohne Kapitel listet die Uebersicht einmalig zum Zuordnen. Hinweis "Datei fehlt" und Export "Zertifikate (ein PDF)" bleiben in der Uebersicht. Kapitel-Liste filtert "Mit Zertifikat".
- **E5 Medien-Details** (Rolle, Fokuspunkt, Lizenz, Urheber): in der Medienbibliothek (#40), nicht im Kapitel.

Im Pilot vereinfacht: Untertyp, Medien-Details, echte Exporte.
