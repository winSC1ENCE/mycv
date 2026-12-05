"""Schneidet ein Originalfoto per Gesichtserkennung zu Hochformat und Quadrat.

Eingabe: assets/<Datei> (Standard: erste Datei assets/_*.JPG oder assets/original.jpg).
Ausgabe: assets/portrait_4x5.jpg (Hochformat 4:5) und assets/photo.jpg (Quadrat 900 px).
Das Gesicht liegt horizontal mittig und vertikal im goldenen Schnitt (38,2 Prozent von oben).
Braucht opencv-python-headless und Pillow. Aufruf: python3 photo_crop.py [assets/datei.jpg]
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageEnhance, ImageOps

PHI = (1 + 5 ** 0.5) / 2
here = Path(__file__).parent / "assets"
src = Path(sys.argv[1]) if len(sys.argv) > 1 else next(iter(sorted(here.glob("_*.JPG")) + [here / "original.jpg"]))
im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")

# Gesicht auf verkleinerter Kopie suchen (schnell, robust), Koordinaten zurueckrechnen.
scale = 1000 / max(im.size)
small = im.resize((round(im.width * scale), round(im.height * scale)))
gray = cv2.cvtColor(np.array(small), cv2.COLOR_RGB2GRAY)
cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
faces = cascade.detectMultiScale(gray, 1.1, 6, minSize=(40, 40))
if len(faces) == 0:
    sys.exit("Kein Gesicht gefunden")
x, y, w, h = (v / scale for v in max(faces, key=lambda f: f[2] * f[3]))
cx, cy = x + w / 2, y + h / 2


def crop(width: float, height: float) -> Image.Image:
    """Ausschnitt width x height um das Gesicht, an den Bildrand geklemmt."""
    left = min(max(cx - width / 2, 0), im.width - width)
    top = min(max(cy - height / PHI ** 2, 0), im.height - height)
    return im.crop((round(left), round(top), round(left + width), round(top + height)))


def finish(img: Image.Image, size: tuple[int, int], name: str) -> None:
    """Skalieren, leicht nachschaerfen und sparsam speichern."""
    img = img.resize(size, Image.LANCZOS)
    img = ImageEnhance.Sharpness(img).enhance(1.15)
    img.save(here / name, quality=88, optimize=True, progressive=True)
    print(name, size, (here / name).stat().st_size // 1024, "KB")


tw = min(w * 4.2, im.width)
finish(crop(tw, tw * 1.25), (1200, 1500), "portrait_4x5.jpg")
side = min(w * 2.55, im.width, im.height)
finish(crop(side, side), (900, 900), "photo.jpg")
print(f"Gesicht ({cx:.0f},{cy:.0f}), Breite {w:.0f} px von {im.width}x{im.height}")
