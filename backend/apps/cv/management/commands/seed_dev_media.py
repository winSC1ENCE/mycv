"""Fill a development database with demo media for a full manual test of the radio.

Adds to the curated seed (run ``load_cv_seed`` first):

- placeholder photos in different sizes and ratios (landscape, portrait, square,
  panorama, very large, very small, transparent logo) as cover and gallery,
- demo PDFs (references, diplomas) and scanned report images as attachments,
- demo certificates with PDF, linked to education, work and a milestone,
- hobby, project (code, woodwork, key only) and milestone chapters,
- technologies per chapter (some hidden in the radio) and a demo access key.

Only for development: refuses to run unless ``DEBUG`` is on (or ``--force``).
Idempotent: demo rows are recognised by markers (alt text ``Demo:``, slug
``demo-``, issuer ``Demo Institute``) and replaced on every run.

Usage::

    python manage.py seed_dev_media
    python manage.py seed_dev_media --remove   # only remove the demo data
"""

from __future__ import annotations

import datetime as dt
import io
from dataclasses import dataclass
from typing import Any

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw

from apps.cv import models

ALT_PREFIX = "Demo: "
SLUG_PREFIX = "demo-"
ISSUER = "Demo Institute"
KEY_LABEL = "Demo key (seed_dev_media)"

P = models.Chapter.Precision
V = models.Chapter.Visibility
R = models.ChapterMedia.Role


@dataclass(frozen=True)
class Photo:
    """A placeholder photo to generate.

    Attributes:
        label: Text drawn on the image and used in the alt text.
        width: Width [px].
        height: Height [px].
        hue: Base colour (RGB).
        transparent: PNG with alpha channel (logo-like), else JPEG.
    """

    label: str
    width: int
    height: int
    hue: tuple[int, int, int]
    transparent: bool = False


LANDSCAPE = Photo("Landscape 1600x900", 1600, 900, (93, 127, 152))
PORTRAIT = Photo("Portrait 900x1600", 900, 1600, (107, 143, 113))
SQUARE = Photo("Square 800x800", 800, 800, (199, 149, 99))
PANORAMA = Photo("Panorama 2400x600", 2400, 600, (161, 104, 143))
LARGE = Photo("Large 3000x2000", 3000, 2000, (63, 138, 135))
SMALL = Photo("Small 240x160", 240, 160, (180, 90, 80))
LOGO = Photo("Logo PNG 600x300", 600, 300, (31, 42, 34), transparent=True)
SCAN = Photo("Scanned report 1240x1754", 1240, 1754, (240, 238, 230))
GALLERY = (LANDSCAPE, PORTRAIT, SQUARE, PANORAMA, LARGE, SMALL)


def _photo_bytes(photo: Photo) -> tuple[bytes, str]:
    """Render a placeholder photo: gradient, frame, diagonal and label.

    Args:
        photo: What to draw.

    Returns:
        File content and extension (``png`` or ``jpg``).
    """
    mode = "RGBA" if photo.transparent else "RGB"
    image = Image.new(mode, (photo.width, photo.height), (0, 0, 0, 0) if photo.transparent else 0)
    draw = ImageDraw.Draw(image)
    if photo.transparent:
        r = min(photo.width, photo.height) // 2 - 10
        cx, cy = photo.width // 2, photo.height // 2
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*photo.hue, 255))
    else:
        for y in range(photo.height):
            f = y / max(1, photo.height - 1)
            draw.line(
                [(0, y), (photo.width, y)],
                fill=tuple(int(c * (1 - 0.45 * f) + 255 * 0.15 * f) for c in photo.hue),
            )
        draw.line([(0, 0), (photo.width, photo.height)], fill=(255, 255, 255), width=3)
        draw.rectangle((4, 4, photo.width - 5, photo.height - 5), outline=(255, 255, 255), width=4)
    ink = (255, 255, 255, 255) if not photo.transparent else (250, 250, 250, 255)
    size = max(12, min(photo.width, photo.height) // 9)
    draw.text(
        (photo.width // 2, photo.height // 2), photo.label, fill=ink, anchor="mm", font_size=size
    )
    out = io.BytesIO()
    if photo.transparent:
        image.save(out, "PNG")
        return out.getvalue(), "png"
    image.save(out, "JPEG", quality=82)
    return out.getvalue(), "jpg"


def _pdf_bytes(title: str, pages: int = 1) -> bytes:
    """Render a simple A4 demo PDF (150 dpi) with a title and text lines.

    Args:
        title: Heading on the first page.
        pages: Number of pages.

    Returns:
        PDF file content.
    """
    images = []
    for n in range(pages):
        page = Image.new("RGB", (1240, 1754), (255, 255, 255))
        draw = ImageDraw.Draw(page)
        draw.text(
            (120, 140), title if n == 0 else f"{title} ({n + 1})", fill=(20, 30, 25), font_size=52
        )
        for i in range(26):
            width = 900 if i % 5 != 4 else 420
            draw.rectangle((120, 260 + i * 48, 120 + width, 276 + i * 48), fill=(195, 201, 198))
        draw.text((120, 1600), "DEMO - not a real document", fill=(160, 60, 60), font_size=30)
        images.append(page)
    out = io.BytesIO()
    images[0].save(out, "PDF", resolution=150, save_all=True, append_images=images[1:])
    return out.getvalue()


class Command(BaseCommand):
    help = "Add demo media, certificates, hobbies, projects and milestones (development only)."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--force", action="store_true", help="Run even if DEBUG is off.")
        parser.add_argument("--remove", action="store_true", help="Only remove the demo data.")

    def handle(self, *args: Any, **options: Any) -> None:
        if not settings.DEBUG and not options["force"]:
            raise CommandError("Development only: DEBUG is off (use --force on a dev database).")
        person = models.Person.objects.order_by("id").first()
        if person is None:
            raise CommandError("No person: run load_cv_seed first.")
        with transaction.atomic():
            removed = self._remove(person)
            if options["remove"]:
                self.stdout.write(self.style.SUCCESS(f"Removed demo data ({removed} media files)."))
                return
            token = self._seed(person)
        self.stdout.write(self.style.SUCCESS("Demo media seeded."))
        self.stdout.write(f"Key link (30 days): http://localhost:3000/?key={token}")

    # ------------------------------------------------------------------ remove

    def _remove(self, person: models.Person) -> int:
        """Delete all demo rows and their files; return the number of media assets."""
        assets = list(models.MediaAsset.objects.filter(alt_text__startswith=ALT_PREFIX))
        models.ChapterMedia.objects.filter(media__in=assets).delete()
        models.Certificate.objects.filter(person=person, issuer=ISSUER).delete()
        demo = models.Chapter.objects.filter(person=person, slug__startswith=SLUG_PREFIX)
        models.ChapterMedia.objects.filter(chapter__in=demo).delete()
        models.Certificate.objects.filter(chapter__in=demo).update(chapter=None)
        demo.delete()
        models.AccessKey.objects.filter(person=person, label=KEY_LABEL).delete()
        for asset in assets:
            asset.delete()  # also removes the derived files
            asset.file.delete(save=False)
        return len(assets)

    # -------------------------------------------------------------------- seed

    def _asset(self, content: bytes, ext: str, alt: str, kind: str) -> models.MediaAsset:
        asset = models.MediaAsset(alt_text=f"{ALT_PREFIX}{alt}", kind=kind)
        asset.file.save(f"demo.{ext}", ContentFile(content), save=False)
        asset.save()
        return asset

    def _photo(self, photo: Photo, alt: str | None = None) -> models.MediaAsset:
        content, ext = _photo_bytes(photo)
        return self._asset(content, ext, alt or photo.label, models.MediaAsset.Kind.IMAGE)

    def _pdf(self, title: str, pages: int = 1) -> models.MediaAsset:
        return self._asset(_pdf_bytes(title, pages), "pdf", title, models.MediaAsset.Kind.DOCUMENT)

    def _link(
        self, chapter: models.Chapter, asset: models.MediaAsset, role: str, order: int = 0
    ) -> None:
        models.ChapterMedia.objects.create(chapter=chapter, media=asset, role=role, order=order)

    def _gallery(self, chapter: models.Chapter, photos: tuple[Photo, ...]) -> None:
        for i, photo in enumerate(photos):
            self._link(
                chapter,
                self._photo(photo, f"{chapter.title} {i + 1} - {photo.label}"),
                R.GALLERY,
                i,
            )

    def _techs(self, chapter: models.Chapter, slugs: list[str]) -> None:
        chapter.technologies.add(*models.Technology.objects.filter(slug__in=slugs))

    def _chapter(self, person: models.Person, slug: str, **fields: Any) -> models.Chapter:
        return models.Chapter.objects.create(person=person, slug=f"{SLUG_PREFIX}{slug}", **fields)

    def _seed(self, person: models.Person) -> str:
        self._existing(person)
        self._hobbies(person)
        self._projects(person)
        self._milestones(person)
        self._radio_flags()
        key = models.AccessKey.objects.create(
            person=person, label=KEY_LABEL, expires_at=timezone.now() + dt.timedelta(days=30)
        )
        return key.token

    def _existing(self, person: models.Person) -> None:
        """Covers, references, reports and certificates for the seeded work/education chapters."""
        covers = (LOGO, LANDSCAPE, SQUARE, SMALL, PORTRAIT, PANORAMA)
        work = list(models.Chapter.objects.filter(person=person, kind="work").order_by("-start"))
        for i, chapter in enumerate(work):
            if i < len(covers) - 1:
                self._link(chapter, self._photo(covers[i], f"{chapter.title} cover"), R.COVER)
            if i % 2 == 0:
                pages = 2 if i == 0 else 1
                self._link(
                    chapter,
                    self._pdf(f"Arbeitszeugnis {chapter.organisation or chapter.title}", pages),
                    R.ATTACHMENT,
                    1,
                )
            self._techs(chapter, ["python", "pyspark", "docker", "postgresql", "git"][: 2 + i % 4])
        edu = list(
            models.Chapter.objects.filter(person=person, kind="education").order_by("-start")
        )
        for i, chapter in enumerate(edu):
            self._link(
                chapter,
                self._photo(covers[(i + 1) % len(covers)], f"{chapter.title} cover"),
                R.COVER,
            )
            if i % 2 == 0:
                self._link(
                    chapter, self._photo(SCAN, f"Zeugnis {chapter.title} (scan)"), R.ATTACHMENT, 1
                )
            else:
                self._link(chapter, self._pdf(f"Diplom {chapter.title}"), R.ATTACHMENT, 1)
        if edu:
            models.Certificate.objects.create(
                person=person,
                chapter=edu[0],
                name="Demo Certificate Data Science",
                name_de="Demo-Zertifikat Data Science",
                issuer=ISSUER,
                issue_date=dt.date(2022, 5, 1),
                media=self._pdf("Demo Certificate Data Science"),
            )
        if work:
            models.Certificate.objects.create(
                person=person,
                chapter=work[-1],
                name="Demo Certificate without file",
                issuer=ISSUER,
                issue_date=dt.date(2015, 3, 1),
            )

    def _hobbies(self, person: models.Person) -> None:
        h1 = self._chapter(
            person,
            "triathlon",
            kind="hobby",
            title="Triathlon (demo)",
            title_de="Triathlon (Demo)",
            start=dt.date(2001, 1, 1),
            start_precision=P.YEAR,
            end=dt.date(2011, 12, 31),
            end_precision=P.YEAR,
            summary="Short, olympic and long distance [Results](https://example.org/results)",
            summary_de="Kurz-, Olympisch- und Lang-Distanz [Resultate](https://example.org/results)",
            details="- Ironman finisher\n- More at https://example.org/blog.",
        )
        self._link(h1, self._photo(LANDSCAPE, "Triathlon cover"), R.COVER)
        self._gallery(h1, GALLERY[:4])
        self._techs(h1, ["python"])
        h2 = self._chapter(
            person,
            "climbing",
            kind="hobby",
            title="Climbing (demo, no date)",
            title_de="Klettern (Demo, ohne Datum)",
            summary="Hobby without start date and without photos.",
            summary_de="Hobby ohne Startdatum und ohne Fotos.",
        )
        self._techs(h2, [])
        h3 = self._chapter(
            person,
            "photography",
            kind="hobby",
            title="Photography (demo, key only)",
            title_de="Fotografie (Demo, nur mit Schluessel)",
            start=dt.date(2015, 6, 1),
            visibility=V.KEY,
            summary="Visible only with the access key.",
            summary_de="Nur mit Schluessel sichtbar.",
        )
        self._link(h3, self._photo(SQUARE, "Photography cover"), R.COVER)
        self._gallery(h3, (PANORAMA, PORTRAIT))

    def _projects(self, person: models.Person) -> None:
        p1 = self._chapter(
            person,
            "radio",
            kind="project",
            subtype="code",
            title="CV Radio (demo project)",
            title_de="CV Radio (Demo-Projekt)",
            start=dt.date(2025, 5, 1),
            summary="Ongoing code project with a full gallery and skills.",
            summary_de="Laufendes Code-Projekt mit voller Galerie und Skills.",
            url="https://example.org/radio",
        )
        self._link(p1, self._photo(LARGE, "CV Radio cover"), R.COVER)
        self._gallery(p1, GALLERY)
        self._techs(
            p1, ["python", "docker", "git", "javascript", "html-css", "postgresql", "kubernetes"]
        )
        p2 = self._chapter(
            person,
            "bench",
            kind="project",
            subtype="woodwork",
            title="Bench No. 1 (demo)",
            title_de="Bank Nr. 1 (Demo)",
            start=dt.date(2024, 3, 1),
            end=dt.date(2024, 9, 30),
            summary="Finished woodwork project; gallery without cover.",
            summary_de="Abgeschlossenes Holzprojekt; Galerie ohne Titelbild.",
        )
        self._gallery(p2, (PORTRAIT, SQUARE, SMALL))
        p3 = self._chapter(
            person,
            "secret",
            kind="project",
            subtype="code",
            title="Secret project (demo, key only)",
            title_de="Geheimes Projekt (Demo, nur mit Schluessel)",
            start=dt.date(2023, 1, 1),
            start_precision=P.YEAR,
            visibility=V.KEY,
            summary="Project only visible with the access key.",
            summary_de="Projekt nur mit Schluessel sichtbar.",
        )
        self._link(p3, self._photo(PANORAMA, "Secret project cover"), R.COVER)
        self._gallery(p3, (LANDSCAPE, LARGE))
        self._techs(p3, ["python"])

    def _milestones(self, person: models.Person) -> None:
        self._chapter(
            person,
            "born",
            kind="milestone",
            title="Born (demo, year only)",
            title_de="Geboren (Demo, nur Jahr)",
            start=dt.date(1980, 1, 1),
            start_precision=P.YEAR,
        )
        award = self._chapter(
            person,
            "pcap",
            kind="milestone",
            subtype="award",
            title="PCAP Certified Associate in Python Programming (demo)",
            title_de="PCAP Zertifikat Python (Demo)",
            start=dt.date(2023, 6, 15),
            start_precision=P.MONTH,
            summary="Certificate attached to a milestone.",
            summary_de="Zertifikat an einem Meilenstein.",
        )
        self._techs(award, ["python"])
        models.Certificate.objects.create(
            person=person,
            chapter=award,
            name="PCAP (demo)",
            name_de="PCAP (Demo)",
            issuer=ISSUER,
            issue_date=dt.date(2023, 6, 15),
            media=self._pdf("PCAP demo certificate"),
        )
        self._chapter(
            person,
            "private",
            kind="milestone",
            title="Private milestone (demo, admin only)",
            title_de="Privater Meilenstein (Demo, nur Admin)",
            start=dt.date(2019, 8, 1),
            visibility=V.PRIVATE,
        )

    def _radio_flags(self) -> None:
        """Hide one used technology in the radio, so the flag can be tested."""
        models.Technology.objects.filter(slug="git").update(show_in_radio=False)
