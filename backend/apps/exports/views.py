"""PDF export endpoint for the CV."""

from __future__ import annotations

import io
import logging
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, cast

from django.conf import settings
from django.http import HttpResponse
from django.template.loader import render_to_string
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from pypdf import PdfReader, PdfWriter
from rest_framework import serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.cv import models
from apps.exports import cv_design

logger = logging.getLogger(__name__)

_PDF_RESPONSE = {(200, "application/pdf"): OpenApiTypes.BINARY}
_LANG_PARAM = OpenApiParameter(
    "lang", OpenApiTypes.STR, enum=["en", "de"], description="Document language (default en)."
)
_INLINE_PARAM = OpenApiParameter(
    "inline", OpenApiTypes.STR, description="1 or true: Content-Disposition inline (preview)."
)
_BASE_URL_PARAM = OpenApiParameter(
    "base_url", OpenApiTypes.URI, description="Visitor-facing origin used for links."
)

VALID_LANGS = {"en", "de"}
CERT_KINDS: set[str] = {models.MediaAsset.Kind.IMAGE, models.MediaAsset.Kind.DOCUMENT}


@dataclass
class _CertEntry:
    """One attachment to render: a CI header plus its scan (image or PDF)."""

    kicker: str
    title: str
    subtitle: str
    dates: str
    media: models.MediaAsset
    is_education: bool = False


def _render_pdf(
    html: str, base_url: str, *, title: str, author: str, font_config: Any | None = None
) -> bytes:
    """Render HTML to PDF via WeasyPrint. Isolated for easy mocking in tests.

    ``font_config`` (a ``weasyprint.text.fonts.FontConfiguration``) lets callers
    that render several documents per request decompress the woff2 fonts once
    instead of on every call.
    """
    from weasyprint import HTML  # imported lazily so test envs without libs can skip

    return cast(
        bytes,
        HTML(string=html, base_url=base_url).write_pdf(
            metadata={"title": title, "author": author},
            font_config=font_config,
        ),
    )


def _inline(request: Request) -> bool:
    """Return whether ``inline=1`` asks for the PDF to open in the browser (preview)."""
    return request.query_params.get("inline") in {"1", "true"}


def _read_css(filename: str) -> str:
    """Load a PDF stylesheet: palette tokens first, font directory filled in."""
    css_path = Path(settings.BASE_DIR) / "templates" / "exports" / filename
    fonts_dir = (Path(settings.BASE_DIR) / "static" / "fonts").resolve()
    colors = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])
    text = css_path.read_text(encoding="utf-8").replace("__FONTS__", str(fonts_dir))
    text = text.replace("__BG__", colors["bg"])
    return cv_design.css_vars(colors) + text


def _localized(obj: object, field: str, lang: str) -> str:
    """Return ``obj.<field>_de`` for German (when non-empty), else ``obj.<field>``."""
    base = getattr(obj, field, "")
    if lang != "de":
        return base
    return getattr(obj, f"{field}_de", "") or base


def _assemble_pdf(parts: list[bytes], *, title: str, author: str) -> bytes:
    """Concatenate PDF byte blobs (rendered pages + raw attachments) into one PDF."""
    writer = PdfWriter()
    for data in parts:
        for page in PdfReader(io.BytesIO(data)).pages:
            writer.add_page(page)
    writer.add_metadata({"/Title": title, "/Author": author})
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


_OPTIONS_SERIALIZER = inline_serializer(
    "CvPdfOptions",
    {
        "palettes": serializers.ListField(child=serializers.JSONField()),
        "default_palette": serializers.CharField(),
        "person_default": inline_serializer(
            "CvPdfPersonDefault",
            {
                "design": serializers.CharField(),
                "variant": serializers.CharField(),
                "palette": serializers.CharField(),
            },
        ),
        "projects": inline_serializer(
            "CvPdfProject",
            {
                "slug": serializers.CharField(),
                "name": serializers.CharField(),
                "show_in_pdf": serializers.BooleanField(),
            },
            many=True,
        ),
    },
)


class CvPdfView(APIView):
    """``GET /api/cv/pdf/?lang=&design=a|b&palette=&variant=onepager|full&projects=`` (staff only).

    Missing ``design``, ``variant`` and ``palette`` fall back to the defaults stored on the
    person; explicit parameters win. ``inline=1`` sends ``Content-Disposition: inline``
    (preview).

    ``projects`` is an optional comma separated list of project slugs (full variant only); it
    replaces the ``show_in_pdf`` selection for this export, in the given order.

    The admin SPA supplies ``base_url`` (the visitor-facing origin) since the
    backend's request Host is the internal proxy.
    """

    permission_classes = [IsAdminUser]

    @extend_schema(parameters=[_LANG_PARAM, _INLINE_PARAM], responses=_PDF_RESPONSE)
    def get(self, request: Request) -> HttpResponse:
        lang = request.query_params.get("lang", "en")
        if lang not in VALID_LANGS:
            raise ValidationError({"lang": f"Must be one of {sorted(VALID_LANGS)}."})

        person = (
            models.Person.objects.filter(is_published=True)
            .prefetch_related(
                "experiences__technologies",
                "educations",
                "certificates",
                "social_links",
            )
            .first()
        )
        if person is None:
            raise NotFound("No published CV.")

        variant = request.query_params.get("variant", person.pdf_variant)
        # The stored design may be b, but the full variant only exists as design a.
        stored_design = cv_design.DEFAULT_DESIGN if variant == "full" else person.pdf_design
        design = request.query_params.get("design", stored_design)
        if design not in cv_design.DESIGNS:
            raise ValidationError({"design": f"Must be one of {list(cv_design.DESIGNS)}."})
        if variant not in cv_design.VARIANTS:
            raise ValidationError({"variant": f"Must be one of {list(cv_design.VARIANTS)}."})
        if variant == "full" and design != cv_design.DEFAULT_DESIGN:
            raise ValidationError({"design": "The full variant only exists as design a."})
        stored_palette = person.pdf_palette if person.pdf_palette in cv_design.palettes() else ""
        palette = request.query_params.get("palette") or stored_palette or cv_design.DEFAULT_PALETTE
        if palette not in cv_design.palettes():
            raise ValidationError({"palette": f"Must be one of {sorted(cv_design.palettes())}."})

        project_slugs: tuple[str, ...] | None = None
        if "projects" in request.query_params:
            project_slugs = tuple(
                slug for slug in request.query_params["projects"].split(",") if slug
            )
            known = set(person.projects.filter(is_published=True).values_list("slug", flat=True))
            unknown = sorted(set(project_slugs) - known)
            if unknown:
                raise ValidationError({"projects": f"Unknown projects: {unknown}."})
            if variant != "full":
                raise ValidationError({"projects": "Only the full variant lists projects."})

        colors = cv_design.tokens(cv_design.palettes()[palette])
        public_url = request.query_params.get("base_url") or request.build_absolute_uri("/")
        photo = person.photo
        photo_path: str | None = None
        if photo is not None and photo.file.name and photo.file.storage.exists(photo.file.name):
            photo_path = photo.file.path
        today = date.today()

        def make(max_points: int) -> cv_design.CvDesign:
            return cv_design.build(
                person,
                lang,
                colors=colors,
                public_url=public_url,
                photo_path=photo_path,
                today=today,
                full=variant == "full",
                project_slugs=project_slugs,
                max_points=max_points,
            )

        base_url = str(settings.BASE_DIR)
        font_config = None
        if variant == "full":
            html = cv_design.render_html(
                design, make(cv_design.MAX_POINTS), colors, today=today, variant=variant
            )
        else:
            from weasyprint.text.fonts import FontConfiguration  # lazy, like _render_pdf

            font_config = FontConfiguration()
            html = cv_design.fit_onepager(
                make, design, colors, today=today, base_url=base_url, font_config=font_config
            )

        pdf_bytes = _render_pdf(
            html,
            base_url=str(settings.BASE_DIR),
            title=f"{person.full_name} — CV",
            author=person.full_name,
            font_config=font_config,
        )

        suffix = "_full" if variant == "full" else ""
        filename = f"{person.first_name}_{person.last_name}_CV_{lang.upper()}{suffix}.pdf"
        resp = HttpResponse(pdf_bytes, content_type="application/pdf")
        disposition = "inline" if _inline(request) else "attachment"
        resp["Content-Disposition"] = f'{disposition}; filename="{filename}"'
        return resp


def _chapter_cert_entries(chapters: list[models.Chapter], lang: str) -> list[_CertEntry]:
    """Scans of the work and education chapters (role ``attachment`` only), work first."""
    present = "heute" if lang == "de" else "Present"
    entries: list[_CertEntry] = []
    for kind in cv_design.CORE_KINDS:
        is_education = kind == models.Chapter.Kind.EDUCATION
        for ch in (c for c in chapters if c.kind == kind and c.start is not None):
            start = ch.start
            assert start is not None
            fmt = "%Y" if ch.start_precision == models.Chapter.Precision.YEAR else "%Y-%m"
            end_fmt = "%Y" if ch.end_precision == models.Chapter.Precision.YEAR else "%Y-%m"
            end_text = ch.end.strftime(end_fmt) if ch.end else ("" if is_education else present)
            dates = start.strftime(fmt) + (f" \u2014 {end_text}" if end_text else "")
            for link in ch.chapter_media.all():
                media = link.media
                if link.role != models.ChapterMedia.Role.ATTACHMENT or media.kind not in CERT_KINDS:
                    continue
                entries.append(
                    _CertEntry(
                        kicker=(
                            ("Ausbildung" if lang == "de" else "Education")
                            if is_education
                            else ("Erfahrung" if lang == "de" else "Experience")
                        ),
                        title=_localized(ch, "title", lang),
                        subtitle=ch.organisation + (f" · {ch.location}" if ch.location else ""),
                        dates=dates,
                        media=media,
                        is_education=is_education,
                    )
                )
    return entries


def _cert_entries(person: models.Person, lang: str) -> list[_CertEntry]:
    """Collect the scans attached to published work/education entries.

    Chapters (``ChapterMedia`` role ``attachment``) once the person has work or education
    chapters, else the legacy ``Experience.media`` / ``Education.media``. Work first, then
    education. Each ``media`` is an image (embedded inline, i.e. converted to a page) or a PDF
    document whose pages are appended after the header.
    """
    migrated, shown = cv_design.exported_chapters(person)
    if migrated:
        return _chapter_cert_entries(shown, lang)
    present = "heute" if lang == "de" else "Present"
    entries: list[_CertEntry] = []

    experiences = (
        models.Experience.objects.filter(person=person, is_published=True, media__isnull=False)
        .select_related("media")
        .order_by("order", "id")
    )
    for exp in experiences:
        media = exp.media
        if media is None or media.kind not in CERT_KINDS:
            continue
        end = exp.end_date.strftime("%Y-%m") if exp.end_date else present
        entries.append(
            _CertEntry(
                kicker="Erfahrung" if lang == "de" else "Experience",
                title=_localized(exp, "role", lang),
                subtitle=exp.company + (f" · {exp.location}" if exp.location else ""),
                dates=f"{exp.start_date.strftime('%Y-%m')} — {end}",
                media=media,
            )
        )

    educations = (
        models.Education.objects.filter(person=person, is_published=True, media__isnull=False)
        .select_related("media")
        .order_by("order", "id")
    )
    for ed in educations:
        media = ed.media
        if media is None or media.kind not in CERT_KINDS:
            continue
        end = f" — {ed.end_date.strftime('%Y')}" if ed.end_date else ""
        entries.append(
            _CertEntry(
                kicker="Ausbildung" if lang == "de" else "Education",
                title=_localized(ed, "degree", lang),
                subtitle=ed.institution + (f" · {ed.location}" if ed.location else ""),
                dates=f"{ed.start_date.strftime('%Y')}{end}",
                media=media,
                is_education=True,
            )
        )

    return entries


class CvPdfOptionsView(APIView):
    """``GET /api/cv/pdf/options/`` - choices for the export form (staff only)."""

    permission_classes = [IsAdminUser]

    @extend_schema(responses={200: _OPTIONS_SERIALIZER})
    def get(self, request: Request) -> Response:
        person = models.Person.objects.filter(is_published=True).first()
        projects = (
            person.projects.filter(is_published=True).order_by("order", "id") if person else []
        )
        return Response(
            {
                "palettes": list(cv_design.palettes()),
                "default_palette": cv_design.DEFAULT_PALETTE,
                "person_default": {
                    "design": person.pdf_design if person else cv_design.DEFAULT_DESIGN,
                    "variant": person.pdf_variant if person else cv_design.DEFAULT_VARIANT,
                    "palette": (person.pdf_palette if person else "") or cv_design.DEFAULT_PALETTE,
                },
                "projects": [
                    {"slug": pr.slug, "name": pr.name, "show_in_pdf": pr.show_in_pdf}
                    for pr in projects
                ],
            }
        )


class CertificatesPdfView(APIView):
    """``GET /api/cv/certificates/pdf/?lang=en|de`` — bundle Experience/Education scans.

    One PDF, staff-only: a cover page, then a CI-styled header per entry with its
    certificate image embedded inline; PDF attachments are merged in after their header.
    """

    permission_classes = [IsAdminUser]

    @extend_schema(
        parameters=[
            _LANG_PARAM,
            OpenApiParameter("design", OpenApiTypes.STR, description="Design id (a or b)."),
            OpenApiParameter(
                "variant", OpenApiTypes.STR, enum=["onepager", "full"], description="Variant."
            ),
            OpenApiParameter("palette", OpenApiTypes.STR, description="Palette id."),
            OpenApiParameter(
                "projects", OpenApiTypes.STR, description="Comma separated project slugs."
            ),
            _INLINE_PARAM,
            _BASE_URL_PARAM,
        ],
        responses=_PDF_RESPONSE,
    )
    def get(self, request: Request) -> HttpResponse:
        lang = request.query_params.get("lang", "en")
        if lang not in VALID_LANGS:
            raise ValidationError({"lang": f"Must be one of {sorted(VALID_LANGS)}."})

        person = models.Person.objects.filter(is_published=True).first()
        if person is None:
            raise NotFound("No published CV.")

        entries = _cert_entries(person, lang)
        if not entries:
            raise NotFound("No certificates to export.")

        missing = [
            name
            for entry in entries
            if (name := entry.media.file.name) and not entry.media.file.storage.exists(name)
        ]
        if missing:
            logger.warning("Certificates export aborted; missing media files: %s", missing)
            raise ValidationError({"missing_files": missing})

        css = _read_css("certificates.css")
        base_url = str(settings.BASE_DIR)
        title = f"{person.full_name} — Certificates"

        # One shared font configuration: fonts are decompressed once per request
        # instead of once per rendered document (cover + every entry header).
        from weasyprint.text.fonts import FontConfiguration  # lazy, like _render_pdf

        font_config = FontConfiguration()

        parts: list[bytes] = [
            _render_pdf(
                render_to_string(
                    "exports/certificates_cover.html",
                    {
                        "person": person,
                        "lang": lang,
                        "count": len(entries),
                        "entries": entries,
                        "css": css,
                    },
                ),
                base_url=base_url,
                title=title,
                author=person.full_name,
                font_config=font_config,
            )
        ]
        for entry in entries:
            media = entry.media
            parts.append(
                _render_pdf(
                    render_to_string(
                        "exports/certificates_entry.html",
                        {
                            "entry": entry,
                            "lang": lang,
                            "css": css,
                            "is_image": media.kind == models.MediaAsset.Kind.IMAGE,
                            "media_path": media.file.path,
                        },
                    ),
                    base_url=base_url,
                    title=title,
                    author=person.full_name,
                    font_config=font_config,
                )
            )
            if media.kind == models.MediaAsset.Kind.DOCUMENT:
                parts.append(Path(media.file.path).read_bytes())

        pdf_bytes = _assemble_pdf(parts, title=title, author=person.full_name)
        filename = f"{person.first_name}_{person.last_name}_Certificates_{lang.upper()}.pdf"
        resp = HttpResponse(pdf_bytes, content_type="application/pdf")
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp
