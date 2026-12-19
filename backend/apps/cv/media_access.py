"""Protected delivery of ``/media/...`` files (concept ``docs/concept/medienschutz.md``).

Every uploaded file is a ``MediaAsset``. Its level follows decision 17:

- ``public``: ``Person.photo`` / ``photo_funny``, cover and gallery of a public
  chapter (#140).
- ``key``: attachments, certificate files, media of a ``key`` chapter and
  assets without any reference.
- ``private``: media only usable in a ``private`` chapter (staff only).

An asset with several references gets the strictest level of all of them.
Unknown, forbidden and malformed paths all answer 404 (no existence leak).

Generated radio clips (``audio/<hash>.mp3``, U5) are no ``MediaAsset``: their
level comes from :func:`apps.cv.audio.access.clip_level`, and they answer single
byte ranges (``206``/``416``) because Safari needs them for ``<audio>``. A Range
header the server does not support (several ranges, another unit, malformed) is
ignored and answered with the whole file (RFC 9110, section 14.2).
"""

from __future__ import annotations

import posixpath
import re
from typing import Any, Final

from django.conf import settings
from django.core import signing
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse, Http404, HttpRequest, HttpResponse
from django.http.response import HttpResponseBase
from django.views.decorators.http import require_safe

from . import media_derive, models

PUBLIC: Final = "public"
KEY: Final = "key"
PRIVATE: Final = "private"

_RANK: Final = {PUBLIC: 0, KEY: 1, PRIVATE: 2}
# Roles of chapter media that are public in a public chapter (cover, gallery; #140).
PUBLIC_ROLES: Final = frozenset({"cover", "gallery"})
_SIGNING_SALT: Final = "mycv.media"
#: Directory of generated radio clips below ``MEDIA_ROOT``.
AUDIO_PREFIX: Final = "audio/"
_RANGE: Final = re.compile(r"^bytes=(\d*)-(\d*)$")
DEFAULT_URL_TTL: Final = 3600


def _strictest(levels: list[str]) -> str:
    """Return the strictest of ``levels``; ``key`` if the list is empty."""
    return max(levels, key=_RANK.__getitem__) if levels else KEY


def media_level(asset: models.MediaAsset) -> str:
    """Return the access level of a media asset.

    Args:
        asset: Stored media asset.

    Returns:
        ``public``, ``key`` or ``private`` (strictest over all references).
    """
    levels: list[str] = []
    if asset.people.exists() or asset.people_funny.exists():
        levels.append(PUBLIC)
    for link in asset.chapter_media.select_related("chapter"):
        if link.chapter.visibility == models.Chapter.Visibility.PRIVATE:
            levels.append(PRIVATE)
        elif (
            not link.requires_key
            and link.role in PUBLIC_ROLES
            and link.chapter.visibility == models.Chapter.Visibility.PUBLIC
        ):
            levels.append(PUBLIC)
        else:
            levels.append(KEY)
    if asset.certificates.exists():
        levels.append(KEY)
    return _strictest(levels)


def clean_media_path(path: str) -> str | None:
    """Normalise a requested media path; None if it is not a plain relative path.

    Args:
        path: Path below ``/media/`` as sent by the client.

    Returns:
        The path with forward slashes, or None for empty, absolute, NUL,
        backslash or ``..`` input.
    """
    if not path or "\x00" in path or "\\" in path or path.startswith("/"):
        return None
    if ".." in path.split("/") or posixpath.normpath(path) != path:
        return None
    return path


def sign_media_path(path: str) -> str:
    """Return the signature token for a media path (for ``?sig=``).

    The serializer calls this only when ``access_granted`` is true.

    Args:
        path: Name of the file below ``MEDIA_ROOT``, e.g. ``uploads/2026/12/a.pdf``.

    Returns:
        Opaque token ``<timestamp>:<mac>``, valid for ``MEDIA_URL_TTL`` seconds.
    """
    signed = signing.TimestampSigner(salt=_SIGNING_SALT).sign(path)
    return signed[len(path) + 1 :]


def signed_media_url(path: str) -> str:
    """Return the URL of a ``key`` file with a short-lived signature.

    Args:
        path: Name of the file below ``MEDIA_ROOT``.

    Returns:
        ``<MEDIA_URL><path>?sig=<token>``; the access key itself is not in the URL.
    """
    return f"{settings.MEDIA_URL}{path}?sig={sign_media_path(path)}"


def path_url(path: str, *, storage_url: str, level: str, access_granted: bool) -> str | None:
    """Return the URL of one stored file at ``level`` (shared by originals and derivatives).

    Args:
        path: Name of the file below ``MEDIA_ROOT``.
        storage_url: Plain URL of the file (used for ``public``).
        level: Access level of the owning asset.
        access_granted: True with a valid access key (or a staff session).

    Returns:
        Plain URL for ``public``, signed URL when ``access_granted``, else None.
    """
    if level == PUBLIC:
        return storage_url
    return signed_media_url(path) if access_granted else None


def preview_url(
    asset: models.MediaAsset, *, access_granted: bool, level: str | None = None
) -> str | None:
    """Return the URL of the PDF first-page preview, or None.

    Args:
        asset: Stored media asset.
        access_granted: True with a valid access key (or a staff session).
        level: Access level; computed with :func:`media_level` if omitted.

    Returns:
        Same access rules as :func:`media_url`; None without preview.
    """
    if not asset.preview:
        return None
    effective = media_level(asset) if level is None else level
    return path_url(
        asset.preview,
        storage_url=str(asset.file.storage.url(asset.preview)),
        level=effective,
        access_granted=access_granted,
    )


def variant_urls(
    asset: models.MediaAsset, *, access_granted: bool, level: str | None = None
) -> list[dict[str, Any]]:
    """Return the WebP width variants as ``[{"width": int, "url": str}]``.

    Args:
        asset: Stored media asset.
        access_granted: True with a valid access key (or a staff session).
        level: Access level; computed with :func:`media_level` if omitted.

    Returns:
        Variants ordered by width; empty when access is not granted for a
        ``key``/``private`` asset or when there are none.
    """
    effective = media_level(asset) if level is None else level
    urls = [
        (
            int(item["width"]),
            path_url(
                str(item["path"]),
                storage_url=str(asset.file.storage.url(item["path"])),
                level=effective,
                access_granted=access_granted,
            ),
        )
        for item in asset.variants
    ]
    return [{"width": width, "url": url} for width, url in sorted(urls) if url is not None]


def media_url(
    asset: models.MediaAsset, *, access_granted: bool, level: str | None = None
) -> str | None:
    """Return the URL an API client may use for an asset, or None.

    Args:
        asset: Stored media asset.
        access_granted: True with a valid access key (or a staff session).
        level: Access level; computed with :func:`media_level` if omitted.

    Returns:
        The plain ``/media/...`` URL for ``public`` files; a signed URL for
        ``key`` and ``private`` files when ``access_granted``; otherwise None
        (also None for an asset without a file).
    """
    if not asset.file:
        return None
    effective = media_level(asset) if level is None else level
    return path_url(
        str(asset.file.name),
        storage_url=str(asset.file.url),
        level=effective,
        access_granted=access_granted,
    )


def _signature_valid(path: str, token: str) -> bool:
    ttl = int(getattr(settings, "MEDIA_URL_TTL", DEFAULT_URL_TTL))
    try:
        signing.TimestampSigner(salt=_SIGNING_SALT).unsign(f"{path}:{token}", max_age=ttl)
    except signing.BadSignature:
        return False
    return True


def _allowed(request: HttpRequest, level: str, path: str) -> bool:
    if level == PUBLIC:
        return True
    if request.user.is_staff:
        return True
    if level == PRIVATE:
        return False
    sig = request.GET.get("sig", "")
    return bool(sig) and _signature_valid(path, sig)


def _asset_for_path(path: str) -> models.MediaAsset | None:
    """Find the asset owning ``path``: the original file or one of its derived files."""
    asset = models.MediaAsset.objects.filter(file=path).first()
    if asset is not None:
        return asset
    match = media_derive.DERIVED_PATTERN.match(path)
    if match is None:
        return None
    for candidate in models.MediaAsset.objects.filter(file__startswith=f"{match['stem']}."):
        if path in media_derive.derived_paths(candidate):
            return candidate
    return None


def _cache_control(level: str) -> str:
    return "public, max-age=3600" if level == PUBLIC else "private, no-store"


class RangeNotSatisfiable(Exception):  # noqa: N818 - named after HTTP 416
    """A single byte range that lies completely outside the file (answer ``416``)."""


def parse_range(header: str, size: int) -> tuple[int, int] | None:
    """Parse a single ``Range: bytes=a-b``, ``bytes=a-`` or ``bytes=-n`` header.

    Args:
        header: Value of the ``Range`` header.
        size: File size [bytes].

    Returns:
        Inclusive ``(first, last)`` byte positions (``last`` clamped to the file),
        or None when the header is to be ignored (malformed, ``last < first``,
        several ranges, another unit): the caller then sends the whole file.

    Raises:
        RangeNotSatisfiable: ``first`` is at or after the end of the file, the
            suffix length is 0 or the file is empty.
    """
    match = _RANGE.match(header.strip())
    if match is None or match[1] == match[2] == "":
        return None
    if match[1] == "":
        suffix = int(match[2])
        if suffix == 0 or size == 0:
            raise RangeNotSatisfiable
        return max(0, size - suffix), size - 1
    first = int(match[1])
    last = int(match[2]) if match[2] else size - 1
    if match[2] and last < first:
        return None
    if first >= size:
        raise RangeNotSatisfiable
    return first, min(last, size - 1)


def _serve_audio(request: HttpRequest, path: str) -> HttpResponseBase:
    """Serve a generated clip with byte-range support (see module docstring)."""
    from .audio.access import clip_level  # lazy: audio.access imports this module

    clip = models.AudioClip.objects.filter(file=path).first()
    if clip is None:
        raise Http404
    level = clip_level(clip)
    if not _allowed(request, level, path):
        raise Http404
    storage = clip.file.storage
    try:
        size = storage.size(path)
        handle = storage.open(path, "rb")
    except (FileNotFoundError, SuspiciousFileOperation, ValueError) as exc:
        raise Http404 from exc
    header = request.headers.get("Range")
    response: HttpResponseBase
    try:
        span = None if header is None else parse_range(header, size)
    except RangeNotSatisfiable:
        handle.close()
        response = HttpResponse(status=416)
        response["Content-Range"] = f"bytes */{size}"
    else:
        if span is None:
            response = FileResponse(handle, content_type="audio/mpeg")
        else:
            with handle:
                first, last = span
                handle.seek(first)
                response = HttpResponse(
                    handle.read(last - first + 1), status=206, content_type="audio/mpeg"
                )
            response["Content-Range"] = f"bytes {first}-{last}/{size}"
    response["Accept-Ranges"] = "bytes"
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = _cache_control(level)
    return response


@require_safe
def serve_protected_media(request: HttpRequest, path: str) -> HttpResponseBase:
    """Serve ``/media/<path>`` if the access level allows it.

    Args:
        request: GET or HEAD request; ``?sig=`` (signed URL) or a staff
            session unlock ``key`` files. The access key itself is not accepted.
        path: Requested path below ``MEDIA_ROOT``.

    Returns:
        The file; ``public`` files with a shared cache header, all others with
        ``Cache-Control: private, no-store``.

    Raises:
        Http404: Malformed path, unknown file, missing file on disk or access
            not granted (never 403).
    """
    clean = clean_media_path(path)
    if clean is None:
        raise Http404
    if clean.startswith(AUDIO_PREFIX):
        return _serve_audio(request, clean)
    asset = _asset_for_path(clean)
    if asset is None:
        raise Http404
    level = media_level(asset)
    if not _allowed(request, level, clean):
        raise Http404
    try:
        handle = asset.file.storage.open(clean, "rb")
    except (FileNotFoundError, SuspiciousFileOperation, ValueError) as exc:
        raise Http404 from exc
    response = FileResponse(handle)
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = _cache_control(level)
    return response
