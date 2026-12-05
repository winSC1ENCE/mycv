"""Rendert die Piloten (A, B) aus data.json nach design/pdf/out/ (PDF und PNG).

Aufruf: python3 build.py [--pal "Aqua Rosa"] [a b]. Braucht jinja2, weasyprint, pymupdf.
Die Paletten stammen aus design/poc/shared/themes.js (eine Quelle). Foto (optional):
design/pdf/assets/photo.jpg (nicht im Repo).
"""
import argparse
import json
import re
from pathlib import Path

import pymupdf
from jinja2 import Environment, FileSystemLoader
from markupsafe import Markup
from weasyprint import HTML

here = Path(__file__).parent
out = here / "out"
out.mkdir(exist_ok=True)


def palettes() -> dict[str, dict[str, str]]:
    """Liest die Paletten aus themes.js: Name, Akzent, Beruf, Ausbildung, Hobby, Hintergrund, Flaeche, Text, Gedaempft."""
    src = (here.parent / "poc/shared/themes.js").read_text(encoding="utf-8")
    keys = ["accent", "work", "school", "life", "bg", "surface", "ink", "muted"]
    result = {}
    for name, colors in re.findall(r'\["([^"]+)"((?:,"#[0-9a-fA-F]{6}"){8})\]', src):
        result[name] = dict(zip(keys, re.findall(r"#[0-9a-fA-F]{6}", colors)))
    return result


def mix(a: str, b: str, t: float) -> str:
    """Mischt Farbe a mit b (t = Anteil von a)."""
    ca, cb = [[int(x[i:i + 2], 16) for i in (1, 3, 5)] for x in (a, b)]
    return "#" + "".join(f"{round(p * t + q * (1 - t)):02x}" for p, q in zip(ca, cb))


def tokens(p: dict[str, str]) -> dict[str, str]:
    """Leitet Soft- und Linienfarben ab (kein color-mix, WeasyPrint-sicher)."""
    t = dict(p)
    t["accent_soft"] = mix(p["accent"], p["surface"], 0.16)
    t["accent_deep"] = mix(p["accent"], p["ink"], 0.55)
    t["line"] = mix(p["ink"], p["surface"], 0.12)
    for k in ("work", "school", "life"):
        t[k + "_soft"] = mix(p[k], p["surface"], 0.16)
    return t


def signal(level: int, color: str, off: str) -> Markup:
    """Fuenf Signal-Balken wie der Sender-Empfang im Radio-Pilot."""
    hs = [4, 7, 10, 13, 16]
    bars = "".join(f'<rect x="{i * 5}" y="{16 - h}" width="3.4" height="{h}" rx="1" fill="{color if i < level else off}"/>' for i, h in enumerate(hs))
    return Markup(f'<svg class="sig" width="24" height="16" viewBox="0 0 24 16">{bars}</svg>')


def year(s: str, end: bool) -> float:
    """'03/2025' oder '2018' zu Jahresbruchteil, 'heute' zu 2026.9."""
    s = s.strip()
    if s == "heute":
        return 2026.9
    if "/" in s:
        m, y = s.split("/")
        return int(y) + (int(m) - 1) / 12 + (1 / 12 if end else 0)
    return int(s) + (0.95 if end else 0.0)


def _tracks(items: list[dict]) -> list[int]:
    """Weist ueberlappenden Stationen verschiedene Spuren zu (Greedy nach Beginn)."""
    ends: list[float] = []
    out = []
    for it in sorted(range(len(items)), key=lambda n: items[n]["a"]):
        for k, e in enumerate(ends):
            if items[it]["a"] >= e + 0.05:
                ends[k] = items[it]["b"]
                out.append((it, k))
                break
        else:
            ends.append(items[it]["b"])
            out.append((it, len(ends) - 1))
    return [k for _, k in sorted(out)]


def _items(d: dict) -> tuple[list[dict], list[dict]]:
    """Stationen mit Nummer (Beruf, 1 = neueste) und Buchstabe (Ausbildung) und Zeitraum als Jahresbruchteil."""
    work, edu = [], []
    for n, e in enumerate(d["experience"], 1):
        a, b = e["period"].split(" - ")
        work.append({"tag": str(n), "label": e["short"], "a": year(a, False), "b": year(b, True)})
    for n, e in enumerate(d["education"]):
        a, b = e["period"].split(" - ")
        edu.append({"tag": "abcdef"[n], "label": e["short"], "a": year(a, False), "b": year(b, True)})
    return work, edu


def metro(d: dict, t: dict[str, str], width: float, dark: bool = False) -> Markup:
    """Zeitskala 2001 bis 2027 als feine Linien mit Stationspunkten (Nummern passen zu den Stationen im Text).

    Beruf liegt ueber der Achse (Nummern), Ausbildung darunter (Buchstaben). Ueberlappende Stationen
    bekommen eine eigene Spur.
    """
    y0, y1 = 2001.0, 2027.0
    x = lambda v: (v - y0) / (y1 - y0) * width
    r, fs, pitch = 1.8, 2.5, 4.4
    work, edu = _items(d)
    tw, te = _tracks(work), _tracks(edu)
    nw = max(tw) + 1
    ya = nw * pitch + 1.0
    ring = t["ink"] if dark else t["surface"]
    lw = t["work"] if not dark else mix(t["work"], "#ffffff", 0.55)
    ls = t["school"] if not dark else mix(t["school"], "#ffffff", 0.55)
    mut = "#ffffffaa" if dark else t["muted"]
    p = [f'<rect x="{x(2026.65):.2f}" y="0" width=".45" height="{ya + 7.6 + 4:.2f}" fill="{t["accent"]}"/>', f'<rect x="0" y="{ya - .12:.2f}" width="{width}" height=".25" fill="{mut}"/>']
    for yy in range(2001, 2027):
        tall = yy % 5 == 0
        p.append(f'<rect x="{x(yy):.2f}" y="{ya - (1.4 if tall else .7):.2f}" width=".2" height="{2.8 if tall else 1.4}" fill="{mut}"/>')
        if tall:
            p.append(f'<text x="{x(yy):.2f}" y="{ya + 4.6:.2f}" font-size="{fs}" font-weight="700" fill="{mut}" text-anchor="middle">{yy}</text>')
    def draw(it, y, col):
        xa, xb = x(it["a"]), x(it["b"])
        p.append(f'<line x1="{xa:.2f}" y1="{y:.2f}" x2="{xb:.2f}" y2="{y:.2f}" stroke="{col}" stroke-width=".55" stroke-linecap="round"/>')
        p.append(f'<circle cx="{xa:.2f}" cy="{y:.2f}" r=".8" fill="{ring}" stroke="{col}" stroke-width=".35"/>')
        if xb - xa > 1.2:
            p.append(f'<circle cx="{xb:.2f}" cy="{y:.2f}" r=".8" fill="{ring}" stroke="{col}" stroke-width=".35"/>')
        cx = (xa + xb) / 2
        p.append(f'<circle cx="{cx:.2f}" cy="{y:.2f}" r="{r}" fill="{col}" stroke="{ring}" stroke-width=".5"/>')
        p.append(f'<text x="{cx:.2f}" y="{y + fs * (.36 - (.085 if it["tag"].isalpha() else 0)):.2f}" font-size="{fs}" font-weight="700" fill="#ffffff" text-anchor="middle">{it["tag"]}</text>')
    for it, k in zip(work, tw):
        draw(it, ya - 2.2 - k * pitch, lw)
    off = 7.6
    for it, k in zip(edu, te):
        draw(it, ya + off + k * pitch, ls)
    h = ya + off + 4.4
    return Markup(f'<svg class="dial" width="{width}mm" height="{h:.1f}mm" viewBox="0 0 {width} {h:.1f}">{"".join(p)}</svg>')


def dial(d: dict, t: dict[str, str], width: float = 170, height: float = 16, dark: bool = False) -> Markup:
    """Kompakte Zeitskala (Kopfbereich)."""
    return metro(d, t, width, dark)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pal", default="Aqua Rosa")
    ap.add_argument("v", nargs="*", default=["a", "b"])
    a = ap.parse_args()
    t = tokens(palettes()[a.pal])
    data = json.loads((here / "data.json").read_text(encoding="utf-8"))
    photo = here / "assets" / "photo.jpg"
    env = Environment(loader=FileSystemLoader(here), autoescape=True)
    env.globals.update(signal=signal, dial=lambda w=170, h=16, dark=False: dial(data, t, w, h, dark))
    css = ":root{" + "".join(f"--{k.replace('_', '-')}:{v};" for k, v in t.items()) + "}"
    for v in a.v:
        html = env.get_template(f"{v}.html.j2").render(d=data, t=t, css=Markup(css), v=v, photo="assets/photo.jpg" if photo.exists() else None)
        (here / f"_{v}.html").write_text(html, encoding="utf-8")
        pdf = out / f"cv-{v}.pdf"
        HTML(filename=str(here / f"_{v}.html")).write_pdf(pdf)
        doc = pymupdf.open(pdf)
        doc[0].get_pixmap(dpi=90).save(out / f"cv-{v}.png")
        print(v, "Seiten:", len(doc))


main()
