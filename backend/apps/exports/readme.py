"""Admin-only PDF export for per-application README documents.

Mermaid diagrams can only be rendered by a browser (JavaScript), and WeasyPrint
runs no JS — so the admin SPA renders each ``mermaid`` fenced block to SVG
client-side and POSTs the SVG strings here. We convert the Markdown body to
sanitized HTML, splice the pre-rendered SVGs back in (in order), and hand the
result to WeasyPrint.

The WeasyPrint/file-IO helpers (:func:`_render_pdf`, :func:`_read_css`) live in
``views.py`` (which depends on the native WeasyPrint lib); this module imports
them so its own logic stays unit-testable.
"""

from __future__ import annotations

import io
import re
from collections.abc import Callable
from typing import Any

import markdown as md
import nh3
from django.conf import settings
from django.http import HttpResponse
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.html import escape
from django.utils.safestring import mark_safe
from django.utils.text import slugify
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, inline_serializer
from pypdf import PdfReader
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.cv import models

from .views import _read_css, _render_pdf

VALID_LANGS = {"en", "de"}
VALID_DOCS = {"readme", "letter"}

# Wider allowlist than the inline CV markdown: README documents are full pages
# (headings, tables, code blocks, diagrams), not short rich-text snippets.
_ALLOWED_TAGS = {
    "p",
    "br",
    "hr",
    "strong",
    "em",
    "ul",
    "ol",
    "li",
    "a",
    "code",
    "pre",
    "span",
    "blockquote",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
}
_ALLOWED_ATTRS = {"a": {"href"}, "code": {"class"}, "pre": {"class"}, "span": {"class"}}

_MARKDOWN_EXTENSIONS = ["sane_lists", "fenced_code", "tables", "nl2br"]

# python-markdown's fenced_code renders ```mermaid as
# <pre><code class="language-mermaid">…</code></pre>; match it after sanitizing.
_MERMAID_BLOCK = re.compile(
    r'<pre><code[^>]*class="[^"]*language-mermaid[^"]*"[^>]*>.*?</code></pre>',
    re.DOTALL,
)

# A run of two-or-more blank lines (Markdown collapses them into one paragraph break).
_BLANK_RUN = re.compile(r"\n(?:[ \t]*\n){2,}")
_FENCED_BLOCK = re.compile(r"(```[\s\S]*?```)")

# READMEs must fit on one page: retry the render down this ladder of diagram
# height caps until the page count reaches 1 (or the ladder is exhausted).
_DIAGRAM_HEIGHT_STEPS = ("150mm", "110mm", "75mm", "50mm")


def _placeholder_context(readme: models.Readme, public_url: str) -> dict[str, str]:
    """Resolve the ``{{token}}`` substitution map for a README.

    Mirrors ``ReadmeSerializer``'s computed fields so the live preview and the
    exported PDF render identical values.
    """
    key = readme.access_key
    return {
        # Angle-bracket autolink so Python-markdown emits a clickable <a> (it does
        # not linkify bare URLs the way the preview's markdown-it does). Valid both
        # bare and inside `[label](<…>)`.
        "{{access_url}}": f"<{public_url}?key={key.token}>" if key else "",
        "{{expires_at}}": (
            timezone.localtime(key.expires_at).strftime("%d.%m.%Y %H:%M") if key else ""
        ),
        "{{version}}": readme.version,
        "{{updated}}": timezone.localtime(readme.updated_at).strftime("%d.%m.%Y"),
    }


def _preserve_blank_lines(text: str) -> str:
    """Keep extra blank lines as ``&nbsp;`` paragraphs (Markdown collapses them).

    Letters use empty lines for layout (address block, gap before the signature).
    A run of N blank lines keeps the normal paragraph break plus N-1 ``&nbsp;``
    paragraphs. Fenced code blocks pass through untouched.
    """

    def replace(match: re.Match[str]) -> str:
        blank_lines = match.group(0).count("\n") - 1
        return "\n\n" + "&nbsp;\n\n" * (blank_lines - 1)

    return "".join(
        part if part.startswith("```") else _BLANK_RUN.sub(replace, part)
        for part in _FENCED_BLOCK.split(text)
    )


def render_readme_body(
    readme: models.Readme, lang: str, public_url: str, *, doc: str = "readme"
) -> str:
    """Return the localized body (README or letter) with ``{{placeholders}}`` substituted."""
    if doc == "letter":
        text = (
            readme.letter_content_de
            if (lang == "de" and readme.letter_content_de)
            else readme.letter_content
        )
        text = _preserve_blank_lines(text)
    else:
        text = readme.content_de if (lang == "de" and readme.content_de) else readme.content
    for token, value in _placeholder_context(readme, public_url).items():
        text = text.replace(token, value)
    return text


def _badges_html(first_key: str, first_val: str, updated: str) -> str:
    """Build the two badge chips injected at the ``{{badges}}`` token.

    The first chip is document-specific (``version`` for a README, ``reference``
    for a letter); the second is always the updated date.
    """
    return (
        '<span class="rm-badges">'
        '<span class="rm-badge">'
        f'<span class="rm-badge__key">{escape(first_key)}</span>'
        f'<span class="rm-badge__val">{escape(first_val)}</span></span>'
        '<span class="rm-badge rm-badge--muted">'
        '<span class="rm-badge__key">updated</span>'
        f'<span class="rm-badge__val">{escape(updated)}</span></span>'
        "</span>"
    )


def _inject_mermaid(html: str, svgs: list[str]) -> str:
    """Replace each ``language-mermaid`` code block with the matching SVG, in order."""
    svg_iter = iter(svgs)

    def replace(match: re.Match[str]) -> str:
        try:
            return next(svg_iter)
        except StopIteration:
            return match.group(0)

    return _MERMAID_BLOCK.sub(replace, html)


def _page_count(pdf: bytes) -> int:
    """Number of pages in a rendered PDF. Isolated for easy mocking in tests."""
    return len(PdfReader(io.BytesIO(pdf)).pages)


def _label_for(doc: str, lang: str) -> str:
    if doc == "letter":
        return "Motivationsschreiben" if lang == "de" else "Motivation Letter"
    return "README"


def _prepare_body(
    readme: models.Readme, lang: str, doc: str, svgs: list[object], public_url: str
) -> str:
    """Markdown -> sanitized HTML for one document body, badges token resolved."""
    ctx = _placeholder_context(readme, public_url)
    body = render_readme_body(readme, lang, public_url, doc=doc)
    raw_html = md.markdown(body, extensions=_MARKDOWN_EXTENSIONS)
    clean = nh3.clean(raw_html, tags=_ALLOWED_TAGS, attributes=_ALLOWED_ATTRS)
    clean = _inject_mermaid(clean, [str(svg) for svg in svgs])
    if doc == "letter":
        badges = _badges_html("reference", readme.letter_reference, ctx["{{updated}}"])
    else:
        badges = _badges_html("version", readme.version, ctx["{{updated}}"])
    return clean.replace("{{badges}}", badges)


def _fit_to_one_page(render: Callable[[str], bytes]) -> tuple[bytes, str]:
    """Re-render via ``render(extra_css)`` with shrinking diagram-height caps
    until the result is a single page (or the shrink ladder is exhausted).

    Returns the final bytes and the extra CSS that produced them, so a caller
    that only needs to know *which* CSS fits (e.g. to reuse it scoped to one
    section of a larger document) doesn't have to re-render from scratch.
    """
    extra_css = ""
    pdf_bytes = render(extra_css)
    for cap in _DIAGRAM_HEIGHT_STEPS:
        if _page_count(pdf_bytes) == 1:
            break
        extra_css = f"\n.rm-body img, .rm-body svg {{ max-height: {cap}; width: auto; }}"
        pdf_bytes = render(extra_css)
    return pdf_bytes, extra_css


def _render_document(
    readme: models.Readme,
    *,
    lang: str,
    doc: str,
    svgs: list[object],
    public_url: str,
    font_config: Any | None = None,
) -> bytes:
    """Render one README/Letter document: markdown -> sanitized HTML -> PDF.

    Shares the corporate-header template/CSS with the other doc type; applies
    the one-page-fit diagram-shrink ladder only for ``doc == "readme"``.
    """
    clean = _prepare_body(readme, lang, doc, svgs, public_url)
    css = _read_css("readme.css")
    label = _label_for(doc, lang)

    def render(extra_css: str = "") -> bytes:
        html = render_to_string(
            "exports/readme.html",
            {
                "name": readme.name,
                "kicker": label,
                "person_name": readme.person.full_name,
                "body": mark_safe(clean),  # nosec B308 B703 # noqa: S308
                "css": css + extra_css,
                "lang": lang,
            },
        )
        return _render_pdf(
            html,
            base_url=str(settings.BASE_DIR),
            title=f"{readme.name} — {label}",
            author=readme.person.full_name,
            font_config=font_config,
        )

    if doc == "readme" and svgs:
        # A README must stay a one-pager: shrink the diagrams stepwise until
        # everything fits (remaining overflow means the text itself is too long).
        pdf_bytes, _ = _fit_to_one_page(render)
        return pdf_bytes
    return render()


def _render_combined_document(
    readme: models.Readme,
    *,
    lang: str,
    letter_doc: str,
    svgs: list[object],
    readme_svgs: list[object],
    public_url: str,
    font_config: Any | None = None,
) -> bytes:
    """Render the README and the Letter as ONE document (one WeasyPrint call).

    A single document — rather than two rendered PDFs merged via ``pypdf`` —
    means the ``@page`` footer's page counter is naturally continuous (1, 2,
    3…) across both parts, since it's one shared pagination context instead of
    two independent ones.
    """
    readme_clean = _prepare_body(readme, lang, "readme", readme_svgs, public_url)
    letter_clean = _prepare_body(readme, lang, letter_doc, svgs, public_url)
    css = _read_css("readme.css")
    readme_label = _label_for("readme", lang)
    letter_label = _label_for(letter_doc, lang)

    # The README section's own pagination is identical whether or not a Letter
    # section follows it (same @page box/margins throughout), so the diagram-fit
    # CSS can be discovered via a standalone-style render and reused here, scoped
    # to the README section only — no need to re-measure inside the combined doc.
    fit_css = ""
    if readme_svgs:

        def render_readme_alone(extra_css: str) -> bytes:
            html = render_to_string(
                "exports/readme.html",
                {
                    "name": readme.name,
                    "kicker": readme_label,
                    "person_name": readme.person.full_name,
                    "body": mark_safe(readme_clean),  # nosec B308 B703 # noqa: S308
                    "css": css + extra_css,
                    "lang": lang,
                },
            )
            return _render_pdf(
                html,
                base_url=str(settings.BASE_DIR),
                title=f"{readme.name} — {readme_label}",
                author=readme.person.full_name,
                font_config=font_config,
            )

        _, fit_css = _fit_to_one_page(render_readme_alone)
        fit_css = fit_css.replace(".rm-body", ".doc-section--readme .rm-body")

    html = render_to_string(
        "exports/readme_combined.html",
        {
            "name": readme.name,
            "person_name": readme.person.full_name,
            "readme_kicker": readme_label,
            "letter_kicker": letter_label,
            "readme_body": mark_safe(readme_clean),  # nosec B308 B703 # noqa: S308
            "letter_body": mark_safe(letter_clean),  # nosec B308 B703 # noqa: S308
            "css": css + fit_css,
            "lang": lang,
        },
    )
    return _render_pdf(
        html,
        base_url=str(settings.BASE_DIR),
        title=f"{readme.name} — README + {letter_label}",
        author=readme.person.full_name,
        font_config=font_config,
    )


class ReadmePdfView(APIView):
    """``POST /api/admin/readmes/<pk>/pdf/`` — stream a rendered README PDF.

    Body: ``{"lang": "en"|"de", "doc": "readme"|"letter", "svgs": [...],
    "base_url": "https://…/", "include_readme": bool, "readme_svgs": [...]}``
    — ``doc`` selects the README or the motivation letter, ``svgs`` are the
    client-rendered Mermaid diagrams for that document (ordered by appearance),
    and ``base_url`` is the visitor-facing origin for the access link.
    ``include_readme`` (only valid when ``doc == "letter"``) merges the README
    PDF in front of the letter into one document; ``readme_svgs`` are the
    README body's own Mermaid diagrams, used only in that case.
    """

    permission_classes = [IsAdminUser]

    @extend_schema(
        request=inline_serializer(
            "ReadmePdfRequest",
            {
                "lang": serializers.ChoiceField(choices=["en", "de"], required=False),
                "doc": serializers.ChoiceField(choices=["readme", "letter"], required=False),
                "svgs": serializers.ListField(child=serializers.CharField(), required=False),
                "base_url": serializers.URLField(required=False),
                "include_readme": serializers.BooleanField(required=False),
                "readme_svgs": serializers.ListField(child=serializers.CharField(), required=False),
            },
        ),
        responses={(200, "application/pdf"): OpenApiTypes.BINARY},
    )
    def post(self, request: Request, pk: int) -> HttpResponse:
        lang = request.data.get("lang", "en")
        if lang not in VALID_LANGS:
            raise ValidationError({"lang": f"Must be one of {sorted(VALID_LANGS)}."})
        doc = request.data.get("doc", "readme")
        if doc not in VALID_DOCS:
            raise ValidationError({"doc": f"Must be one of {sorted(VALID_DOCS)}."})
        svgs = request.data.get("svgs", [])
        if not isinstance(svgs, list):
            raise ValidationError({"svgs": "Must be a list of SVG strings."})
        include_readme = bool(request.data.get("include_readme", False))
        if include_readme and doc != "letter":
            raise ValidationError({"include_readme": 'Only valid when doc is "letter".'})
        readme_svgs = request.data.get("readme_svgs", [])
        if not isinstance(readme_svgs, list):
            raise ValidationError({"readme_svgs": "Must be a list of SVG strings."})

        readme = get_object_or_404(
            models.Readme.objects.select_related("access_key", "person"), pk=pk
        )

        # Prefer the client's public origin: behind the dev proxy the request Host
        # is the internal "backend:8000", not what the visitor's browser sees.
        base_url = request.data.get("base_url")
        if not (isinstance(base_url, str) and base_url.startswith(("http://", "https://"))):
            base_url = request.build_absolute_uri("/")
        public_url = base_url

        # Shared across every render in this request: decompress the woff2 fonts
        # once instead of once per document (mirrors CertificatesPdfView).
        from weasyprint.text.fonts import FontConfiguration  # lazy, like _render_pdf

        font_config = FontConfiguration()

        slug = slugify(readme.name) or "readme"
        if include_readme:
            pdf_bytes = _render_combined_document(
                readme,
                lang=lang,
                letter_doc=doc,
                svgs=svgs,
                readme_svgs=readme_svgs,
                public_url=public_url,
                font_config=font_config,
            )
            filename = f"{slug}-letter-with-readme.pdf"
        else:
            pdf_bytes = _render_document(
                readme,
                lang=lang,
                doc=doc,
                svgs=svgs,
                public_url=public_url,
                font_config=font_config,
            )
            filename = f"{slug}-letter.pdf" if doc == "letter" else f"{slug}.pdf"

        resp = HttpResponse(pdf_bytes, content_type="application/pdf")
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp
