"""Content hashes of clips and chapter sources (contract section 2, "Hashes")."""

from __future__ import annotations

import datetime as dt
import hashlib
import json
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from .constants import OUTPUT_FORMAT

if TYPE_CHECKING:
    from apps.cv.models import Chapter


def canonical(data: Mapping[str, Any]) -> bytes:
    """Serialise ``data`` deterministically (sorted keys, no spaces, UTF-8).

    Args:
        data: JSON-serialisable mapping.

    Returns:
        UTF-8 encoded canonical JSON.
    """
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def _sha256(data: Mapping[str, Any]) -> str:
    return hashlib.sha256(canonical(data)).hexdigest()


def text_hash(
    text: str,
    voice_id: str,
    model: str,
    settings: Mapping[str, Any],
    output_format: str = OUTPUT_FORMAT,
) -> str:
    """Return the cache key of a clip.

    The language is not part of the hash: the same text with the same voice is the
    same clip. The output format is: a new format must not reuse the old files.

    Args:
        text: Text exactly as sent to the provider.
        voice_id: ElevenLabs voice id.
        model: ElevenLabs model id.
        settings: Voice settings sent with the request.
        output_format: ElevenLabs ``output_format`` of the request.

    Returns:
        SHA-256 hex digest (64 characters).
    """
    return _sha256(
        {
            "model": model,
            "output_format": output_format,
            "settings": dict(settings),
            "text": text,
            "voice_id": voice_id,
        }
    )


def _iso(value: dt.date | None) -> str | None:
    return value.isoformat() if value is not None else None


def chapter_source_hash(chapter: Chapter, lang: str) -> str:
    """Return the hash of the chapter fields a speech text is based on.

    ``de`` uses ``title_de``, ``summary_de`` and ``details_de``; ``en`` uses
    ``title``, ``summary`` and ``details``. There is no fallback between the
    languages.

    Args:
        chapter: Source chapter.
        lang: ``de`` or ``en``.

    Returns:
        SHA-256 hex digest (64 characters).
    """
    suffix = "_de" if lang == "de" else ""
    return _sha256(
        {
            "title": getattr(chapter, f"title{suffix}"),
            "organisation": chapter.organisation,
            "start": _iso(chapter.start),
            "start_precision": chapter.start_precision,
            "end": _iso(chapter.end),
            "end_precision": chapter.end_precision,
            "summary": getattr(chapter, f"summary{suffix}"),
            "details": getattr(chapter, f"details{suffix}"),
        }
    )
