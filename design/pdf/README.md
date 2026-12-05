# PDF-Piloten (Einseiter)

Statische Entwuerfe fuer den neuen PDF-Export, im Design von `design/poc/` (Radio bynico.ch). Nicht Teil der Vue-App. Zwei Designs (A Radio-Display, B Vorlage, nur Einseiter), im Admin waehlbar geplant (U3-6), gerendert mit WeasyPrint wie spaeter im Backend.

## Ablauf
```
pip install jinja2 weasyprint pymupdf opencv-python-headless==4.10.0.84
python3 photo_crop.py          # Originalfoto aus assets/ per Gesichtserkennung zuschneiden (goldener Schnitt)
python3 build.py               # alle Varianten nach out/ (PDF und PNG)
python3 build.py --pal "Mint" a  # andere Palette, nur Variante A
python3 check.py               # Layout pruefen: Seitenzahl, Rand, Textueberlappung
```

- Paletten kommen aus `../poc/shared/themes.js` (Standard: Aqua Rosa). Abgeleitete Farben (Soft, Linie) rechnet `build.py`.
- Daten: `data.json` (ohne Telefon und Adresse, das Repo ist oeffentlich). Im echten Export kommen sie aus der Datenbank.
- Fotos nicht im Repo: Originalfoto nach `assets/` legen (zum Beispiel `assets/_A747120.JPG`), `photo_crop.py` erzeugt `assets/portrait_4x5.jpg` (Hochformat) und `assets/photo.jpg` (Quadrat).
- Bewertungen (1 bis 5) werden ueberall als Signal-Balken dargestellt.
