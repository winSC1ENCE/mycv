"""Derived files of a ``MediaAsset``: WebP width variants and PDF first-page previews.

Derived files live next to the original (``<stem>__w400.webp``, ``<stem>__preview.webp``)
and are recorded on the asset (``variants``, ``preview``). They are never public on
their own: :mod:`apps.cv.media_access` serves them with the access level and the
signature rules of the original (concept ``docs/concept/medienschutz.md``).

Generation never raises: a broken or unsupported file simply has no derived files.
"""

from __future__ import annotations

import base64
import io
import logging
import posixpath
import re
from typing import TYPE_CHECKING, Any, Final

import pypdfium2  # type: ignore[import-untyped]
from django.core.files.base import ContentFile
from PIL import Image, ImageFilter, ImageOps

if TYPE_CHECKING:
    from .models import MediaAsset

logger = logging.getLogger(__name__)

VARIANT_WIDTHS: Final = (400, 800, 1600)
PREVIEW_WIDTH: Final = 800
WEBP_QUALITY: Final = 82
# Key-only photos: public placeholder, so small that no detail survives (#147).
BLUR_WIDTH: Final = 24
BLUR_RADIUS: Final = 2
BLUR_QUALITY: Final = 40
IMAGE_EXTENSIONS: Final = frozenset({".png", ".jpg", ".jpeg", ".webp", ".gif"})
# Aspect ratios (width / height) outside this range are "strongly deviating" (auto fit).
AUTO_RATIO_MIN: Final = 0.6
AUTO_RATIO_MAX: Final = 2.2
DERIVED_PATTERN: Final = re.compile(r"^(?P<stem>.+)__(?:preview|w\d+)\.webp$")
_ALPHA_MODES: Final = frozenset({"RGBA", "LA", "PA"})


def derived_name(path: str, label: str) -> str:
    """Return the storage name of a derived file.

    Args:
        path: Storage name of the original, e.g. ``uploads/2026/12/a.pdf``.
        label: ``preview`` or ``w<width>``.

    Returns:
        ``<path without extension>__<label>.webp``.
    """
    return f"{posixpath.splitext(path)[0]}__{label}.webp"


def derived_paths(asset: MediaAsset) -> list[str]:
    """Return all recorded derived storage names of an asset (preview and variants)."""
    paths = [str(item["path"]) for item in asset.variants]
    return [asset.preview, *paths] if asset.preview else paths


def _has_transparency(image: Image.Image) -> bool:
    if image.mode in _ALPHA_MODES:
        return bool(image.convert("RGBA").getchannel("A").getextrema() != (255, 255))
    return "transparency" in image.info


def _auto_fit(image: Image.Image, extension: str) -> str:
    """Return ``contain`` for transparent or strongly deviating images, else ``cover``."""
    ratio = image.width / image.height
    transparent = extension == ".png" and _has_transparency(image)
    return "contain" if transparent or not AUTO_RATIO_MIN <= ratio <= AUTO_RATIO_MAX else "cover"


def _encode(image: Image.Image) -> bytes:
    keep_alpha = image.mode in _ALPHA_MODES or "transparency" in image.info
    flat = image.convert("RGBA" if keep_alpha else "RGB")
    buffer = io.BytesIO()
    flat.save(buffer, format="WEBP", quality=WEBP_QUALITY)
    return buffer.getvalue()


def _store(asset: MediaAsset, name: str, image: Image.Image) -> str:
    storage = asset.file.storage
    if storage.exists(name):
        storage.delete(name)
    return str(storage.save(name, ContentFile(_encode(image))))


def _scaled(image: Image.Image, width: int) -> Image.Image:
    return image.resize(
        (width, max(1, round(image.height * width / image.width))), Image.Resampling.LANCZOS
    )


def blur_data_uri(image: Image.Image) -> str:
    """Return a tiny, blurred WebP of ``image`` as a ``data:`` URI.

    Args:
        image: Decoded image (any mode).

    Returns:
        ``data:image/webp;base64,...`` of a ``BLUR_WIDTH`` px wide, blurred copy.
    """
    small = _scaled(image.convert("RGB"), BLUR_WIDTH).filter(ImageFilter.GaussianBlur(BLUR_RADIUS))
    buffer = io.BytesIO()
    small.save(buffer, format="WEBP", quality=BLUR_QUALITY)
    return "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def _image_derivatives(asset: MediaAsset, extension: str) -> dict[str, Any]:
    with asset.file.open("rb") as handle, Image.open(handle) as opened:
        animated = getattr(opened, "n_frames", 1) > 1
        image = ImageOps.exif_transpose(opened)
        image.load()
    result: dict[str, Any] = {
        "width": image.width,
        "height": image.height,
        "auto_fit": _auto_fit(image, extension),
        "variants": [],
        "blur": blur_data_uri(image),
    }
    if animated:
        return result
    for width in (w for w in VARIANT_WIDTHS if w < image.width):
        path = _store(asset, derived_name(str(asset.file.name), f"w{width}"), _scaled(image, width))
        result["variants"].append({"width": width, "path": path})
    return result


def _pdf_preview(asset: MediaAsset) -> dict[str, Any]:
    with asset.file.open("rb") as handle:
        document = pypdfium2.PdfDocument(handle.read())
    try:
        page = document[0]
        scale = PREVIEW_WIDTH / page.get_width()
        image = page.render(scale=scale).to_pil()
    finally:
        document.close()
    return {"preview": _store(asset, derived_name(str(asset.file.name), "preview"), image)}


def remove_derived(asset: MediaAsset) -> None:
    """Delete the derived files recorded on the asset (missing files are ignored)."""
    for path in derived_paths(asset):
        asset.file.storage.delete(path)


def generate(asset: MediaAsset) -> bool:
    """Generate derived files for an asset and record them on it.

    Replaces earlier derived files. Images get ``width``, ``height``, ``auto_fit``,
    a tiny blurred ``blur`` data URI and WebP ``variants`` narrower than the
    original; PDFs get a ``preview`` (first page). Anything else, and any
    unreadable file, yields no change.

    Args:
        asset: Saved asset with a file.

    Returns:
        True if the file could be processed.
    """
    if not asset.file:
        return False
    extension = posixpath.splitext(str(asset.file.name))[1].lower()
    try:
        remove_derived(asset)
        asset.preview, asset.variants, asset.blur = "", [], ""
        if extension in IMAGE_EXTENSIONS:
            found = _image_derivatives(asset, extension)
        elif extension == ".pdf":
            found = _pdf_preview(asset)
        else:
            return False
    except OSError, ValueError, SyntaxError, pypdfium2.PdfiumError, Image.DecompressionBombError:
        logger.warning("Could not derive files for media asset %s", asset.pk)
        return False
    for key, value in found.items():
        setattr(asset, key, value)
    return True
