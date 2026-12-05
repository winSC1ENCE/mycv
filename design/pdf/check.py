"""Layout-Pruefung der gerenderten Piloten: Seitenzahl, Text ausserhalb der Seite, ueberlappender Text.

Aufruf: python3 check.py [a b c ...]. Rueckgabe 1 bei Befunden. Misst die Boxen von WeasyPrint (px, 96 dpi).
"""
import sys
from pathlib import Path

from weasyprint import HTML
from weasyprint.formatting_structure import boxes

here = Path(__file__).parent
MM = 96 / 25.4
PAGE_W, PAGE_H = 210 * MM, 297 * MM
MARGIN = 6 * MM


def text_boxes(box):
    """Alle nicht leeren Textboxen, auch unter absolut positionierten Elementen."""
    if isinstance(box, boxes.TextBox) and box.text.strip():
        yield box
    for child in getattr(box, "children", []):
        yield from text_boxes(child)


def block_boxes(box):
    """Alle Boxen mit zugehoeriger HTML-Klasse oder Attribut (Elemente, nicht Text)."""
    el = getattr(box, "element", None)
    if el is not None and not isinstance(box, boxes.TextBox):
        yield box, el
    for child in getattr(box, "children", []):
        yield from block_boxes(child)


FRAMES = {"hero", "tile", "card", "col", "band", "mid", "left", "right", "main", "aside", "disp", "hd", "lanesc", "arch", "intro"}


def rect(b):
    return b.position_x, b.position_y, b.position_x + b.width, b.position_y + b.height


def main() -> int:
    problems = 0
    for v in sys.argv[1:] or ["a", "b"]:
        f = here / f"_{v}.html"
        if not f.exists():
            continue
        doc = HTML(filename=str(f)).render()
        msgs = []
        if len(doc.pages) != 1:
            msgs.append(f"{len(doc.pages)} Seiten statt 1")
        tbs = list(text_boxes(doc.pages[0]._page_box))
        for b in tbs:
            x0, y0, x1, y1 = rect(b)
            if x0 < MARGIN * .5 or x1 > PAGE_W - MARGIN * .5 or y1 > PAGE_H - MARGIN * .5 or y0 < 0:
                msgs.append(f"Text nah am Rand oder ausserhalb: '{b.text.strip()[:30]}' ({x0 / MM:.0f},{y0 / MM:.0f})mm")
        for i, a in enumerate(tbs):
            ax0, ay0, ax1, ay1 = rect(a)
            for b in tbs[i + 1:]:
                bx0, by0, bx1, by1 = rect(b)
                w, h = min(ax1, bx1) - max(ax0, bx0), min(ay1, by1) - max(ay0, by0)
                if w > 2 and h > 5:
                    msgs.append(f"Ueberlappung: '{a.text.strip()[:24]}' mit '{b.text.strip()[:24]}' bei ({max(ax0, bx0) / MM:.0f},{max(ay0, by0) / MM:.0f})mm")
        blocks = list(block_boxes(doc.pages[0]._page_box))
        groups: dict[str, list[float]] = {}
        for bx, el in blocks:
            g = el.get("data-bottom")
            if g:
                groups.setdefault(g, []).append(bx.position_y + bx.margin_height() - bx.margin_top if False else bx.border_box_y() + bx.border_height())
        for g, vals in groups.items():
            if max(vals) - min(vals) > 0.6:
                msgs.append(f"Boxen '{g}' nicht buendig: Unterkanten {', '.join(f'{x / MM:.1f}' for x in vals)} mm")
        xs = [(bx.border_box_x(), bx.border_box_x() + bx.border_width()) for bx, el in blocks if set((el.get("class") or "").split()) & FRAMES]
        if xs:
            left, right = min(x for x, _ in xs), max(e for _, e in xs)
            if abs(left - (PAGE_W - right)) > 2.2 * MM:
                msgs.append(f"Seitenraender ungleich: links {left / MM:.1f} mm, rechts {(PAGE_W - right) / MM:.1f} mm")
        print(f"{v}: {'OK' if not msgs else str(len(msgs)) + ' Befunde'}")
        for m in msgs[:12]:
            print("   ", m)
        problems += len(msgs)
    return 1 if problems else 0


sys.exit(main())
