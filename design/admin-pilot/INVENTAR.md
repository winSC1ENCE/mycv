# Inventar Admin: heute -> neu (U3, #37/#39)

Regel (Entscheid Nicolas 2026-12-18): Alles, was der heutige Admin kann, kommt in die neue Konsole, angepasst an das Radio-Layout. Was nicht mehr noetig ist, faellt weg. Was praktisch waere, kommt dazu.

Legende: **Behalten** (Funktion bleibt, neue Bedienung), **Zusammengelegt** (in eine andere Seite), **Entfaellt** (Vorschlag, Entscheid noetig), **Neu**.

## Seiten heute (10 Ansichten unter `frontend/src/views/admin/`)

| Heute | Inhalt heute | Neu | Status |
|---|---|---|---|
| Dashboard | PDF-Export Lebenslauf (Variante Full/Einseiter, Design A/B, Palette, Sprache, Projektauswahl, Vorschau), Export Zertifikate | **Uebersicht**: offene Punkte + Export-Karte (Lebenslauf DE/EN, Zertifikate als ein PDF, Vorschau). Export pro Bewerbung im Bewerbungs-Detail | Behalten, erweitert |
| Person | Vorname, Nachname, Titel, Tagline, Zusammenfassung, Radio-Kurztext (je DE/EN), E-Mail, Telefon, Adresse, Ort, Geburtsdatum, Zivilstand DE/EN, Slug, Impressum DE/EN, Foto, KI-Avatar, PDF-Standards (Design, Variante, Palette) | **Person**: Name und Kontakt, Texte DE/EN nebeneinander, Fotos, Links, Persoenliches (nur PDF), PDF-Standards | Behalten |
| Kapitel | Bahn, Untertyp, Titel und Kurztitel DE/EN, Organisation, Ort, Von/Bis mit Genauigkeit, laufend, Kurztext und Details DE/EN, Sichtbarkeit, veroeffentlicht, im PDF, Technologien, Website, Repository, Reihenfolge, Medien (Rolle, Fokuspunkt, Lizenz, Urheber) | **Kapitel** Liste + Detail (Ziehen zum Sortieren, Duplizieren, DE/EN nebeneinander, fehlende Uebersetzung markiert) | Behalten |
| Skills | Kategorien (Name DE/EN, Slug, veroeffentlicht) und Skills (Name DE/EN, Stufe, im PDF, Technologien) | geht in **Stack** auf: Stufe und Kategorie gehoeren zur Technologie (#158) | Entfaellt als Seite (Entscheid E1) |
| Technologien | Name, Kategorie, veroeffentlicht, im Radio | **Stack**: eine Zeile pro Technologie, Stufe 1-5, Schalter Radio, Vorschau | Zusammengelegt |
| Social Links | Plattform, Bezeichnung, URL, veroeffentlicht | Abschnitt **Links** in Person (Ziehen zum Sortieren) | Zusammengelegt |
| Zugangsschluessel | Bezeichnung, Ablauf, Link kopieren, widerrufen | **Zugangslinks** (Pflichtfeld "Fuer wen?", 7/30/90 Tage, sperren/aktivieren) und direkt in der Bewerbung | Behalten |
| Readmes | Firma, README DE/EN, Version, Status, Zugangslink | **Bewerbungen** | Zusammengelegt |
| Letters | Motivationsschreiben DE/EN, Referenz | **Bewerbungen** | Zusammengelegt |
| Zertifikate | Name DE/EN, Aussteller, Datum, Beschreibung DE/EN, Kapitel, Technologien, Datei, veroeffentlicht | **Zertifikate** Liste (neueste zuerst, fehlende Datei markiert) + Detail | Behalten |

## Neu

- Uebersicht mit offenen Punkten: fehlende Uebersetzungen, leerer Radio-Stack, Bewerbung ohne Schreiben, Zertifikat ohne Datei.
- Autosave ueberall mit sichtbarem Status, "Rueckgaengig" statt Bestaetigungsdialog.
- DE und EN nebeneinander (Handy: Umschalter), fehlende Sprache mit Vorlage aus der anderen.
- Bewerbung als ein Buendel: README, Motivationsschreiben, Zugangslink, PDF-Export mit Kapitelauswahl.
- Duplizieren von Kapiteln (Kopie startet privat).
- **Rechtliches**: Impressum und alle Texte der Datenschutzseite DE/EN (#176).
- Zeichenzaehler bei Texten.
- Spaeter: Medienbibliothek (#40), Sprechtexte und Audio pro Kapitel (U5), Palette und PDF-Design waehlbar (#48, #50).

## Offene Entscheide

- **E1 Skills:** Die Seite Skills (Kategorien, Stufen, "im PDF") entfaellt, Stufe und Kategorie wandern an die Technologie, das PDF leitet seine Skill-Liste daraus ab. Vorschlag: ja.
- **E2 "veroeffentlicht" vs. Sichtbarkeit:** Kapitel haben beides (`is_published` und `visibility`). Vorschlag: nur noch Sichtbarkeit (Oeffentlich / Mit Link / Privat), "nicht veroeffentlicht" = Privat. Bei Zertifikaten und Links bleibt ein einfacher Schalter "Sichtbar".
- **E3 Slug** (Person, Kategorien): technisch, nicht mehr im Formular zeigen, automatisch aus dem Namen. Vorschlag: ja.
- **E4 Datumsgenauigkeit** (Jahr/Monat/Tag) bei Kapiteln: im Pilot nur Monat. Vorschlag: Monat als Standard, Jahr/Tag ueber einen kleinen Umschalter.
- **E5 Medien-Details** (Rolle, Fokuspunkt, Lizenz, Urheber): in der Medienbibliothek (#40) statt im Kapitel.

Im Pilot vereinfacht: Untertyp, Datumsgenauigkeit, Medien-Details, echte Exporte.
