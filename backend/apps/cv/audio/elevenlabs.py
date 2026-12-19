"""Minimal ElevenLabs text-to-speech client (stdlib only, contract section 5).

The API key is read from ``os.environ["ELEVENLABS_API_KEY"]`` at call time only. It
is never stored in Django settings, never logged and never part of an error
message. Tests replace :func:`_urlopen`; the test suite never reaches the network.
"""

from __future__ import annotations

import json
import logging
import os
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Mapping
from typing import Any, Final

from .constants import OUTPUT_FORMAT
from .hashing import text_hash

logger = logging.getLogger(__name__)

#: Fixed API base; only this HTTPS host is ever contacted.
API_BASE: Final = "https://api.elevenlabs.io"
#: Name of the environment variable that holds the key.
API_KEY_ENV: Final = "ELEVENLABS_API_KEY"
#: Request timeout [s].
TIMEOUT: Final = 60
#: Largest accepted response body [bytes] (20 MB).
MAX_BYTES: Final = 20 * 1024 * 1024


class ElevenLabsError(Exception):
    """The provider call failed; carries the HTTP status (0 without response)."""

    def __init__(self, status: int, message: str) -> None:
        self.status = status
        self.message = message
        super().__init__(f"ElevenLabs error {status}: {message}")


class MissingApiKey(ElevenLabsError):  # noqa: N818 - name fixed by the contract
    """``ELEVENLABS_API_KEY`` is not set on the server."""

    def __init__(self) -> None:
        super().__init__(0, f"{API_KEY_ENV} is not set on the server.")


def api_key_present() -> bool:
    """True if a non-empty ``ELEVENLABS_API_KEY`` is in the environment."""
    return bool(os.environ.get(API_KEY_ENV))


def _urlopen(request: urllib.request.Request, timeout: float) -> Any:
    """Open ``request`` (test seam: tests patch this function).

    Args:
        request: Prepared request to :data:`API_BASE`.
        timeout: Timeout [s].

    Returns:
        The HTTP response (a context manager with ``read``, ``headers``, ``status``).
    """
    # The URL is built from the constant HTTPS base above (checked in synthesize).
    return urllib.request.urlopen(request, timeout=timeout)  # nosec B310  # noqa: S310


def _short(body: bytes) -> str:
    """First 200 characters of an error body, as text."""
    return body[:200].decode("utf-8", errors="replace").strip()


def synthesize(text: str, *, voice_id: str, model: str, settings: Mapping[str, Any]) -> bytes:
    """Convert ``text`` to MP3 with ElevenLabs.

    Args:
        text: Text to speak (sent unchanged).
        voice_id: ElevenLabs voice id (letters and digits).
        model: ElevenLabs model id.
        settings: ``voice_settings`` of the request.

    Returns:
        MP3 bytes (``mp3_44100_128``).

    Raises:
        MissingApiKey: No key in the environment.
        ElevenLabsError: HTTP or network error, empty, oversized or non-audio answer.
    """
    key = os.environ.get(API_KEY_ENV, "")
    if not key:
        raise MissingApiKey
    path = f"/v1/text-to-speech/{urllib.parse.quote(voice_id, safe='')}"
    url = f"{API_BASE}{path}?{urllib.parse.urlencode({'output_format': OUTPUT_FORMAT})}"
    if urllib.parse.urlsplit(url).scheme != "https":
        raise ElevenLabsError(0, "Refusing a non-HTTPS URL.")
    body = json.dumps({"text": text, "model_id": model, "voice_settings": dict(settings)})
    request = urllib.request.Request(  # noqa: S310 - fixed HTTPS base
        url,
        data=body.encode("utf-8"),
        method="POST",
        headers={
            "xi-api-key": key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        },
    )
    logger.info(
        "ElevenLabs synthesis",
        extra={
            "voice_id": voice_id,
            "model": model,
            "characters": len(text),
            "text_hash": text_hash(text, voice_id, model, settings),
        },
    )
    try:
        with _urlopen(request, TIMEOUT) as response:
            content_type = str(response.headers.get("Content-Type", ""))
            data: bytes = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise ElevenLabsError(exc.code, _short(exc.read() or b"")) from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ElevenLabsError(0, type(exc).__name__) from None
    if len(data) > MAX_BYTES:
        raise ElevenLabsError(200, "Response larger than 20 MB.")
    if not data:
        raise ElevenLabsError(200, "Empty response.")
    if not content_type.startswith("audio/"):
        raise ElevenLabsError(200, f"Unexpected content type {content_type[:60]!r}.")
    return data
