"""Protected delivery of ``/media/...`` files (concept ``docs/concept/medienschutz.md``).

Every uploaded file is a ``MediaAsset``. Its level follows decision 17:

- ``public``: ``Person.photo`` / ``photo_funny``, cover and gallery of a public
  chapter (#140).
- ``key``: attachments, certificate files, media of a ``key`` chapter, media
  only referenced by the legacy entries (experience, education, project) and
  assets without any reference. Chapters replace the legacy entries: once an
  asset is linked to a chapter, the legacy references no longer count.
- ``private``: media only usable in a ``private`` chapter (staff only).

An asset with several references gets the strictest level of all of them.
Unknown, forbidden and malformed paths all answer 404 (no existence leak).
"""

from __future__ import annotations

import posixpath
from typing import Any, Final

from django.conf import settings
from django.core import signing
from django.core.exceptions import SuspiciousFileOperation
from django.http import FileResponse, Http404, HttpRequest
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
    legacy = (
        ("certificates",) if levels else ("certificates", "experiences", "educations", "projects")
    )
    for related in legacy:
        if getattr(asset, related).exists():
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
    response["Cache-Control"] = "public, max-age=3600" if level == PUBLIC else "private, no-store"
    return response
