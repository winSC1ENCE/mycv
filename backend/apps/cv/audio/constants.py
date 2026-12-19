"""Constants of the radio audio track (contract section 1)."""

from __future__ import annotations

from typing import Any, Final

#: Languages a speech text and a clip can have, in display order.
AUDIO_LANGS: Final = ("de", "en")
#: Stations of the CV show (``StationId`` in ``frontend/src/radio/stations.ts``).
STATION_KEYS: Final = ("role", "stack", "exp", "edu", "lang", "contact")
#: Intro variants: ``all`` plus one per time-travel lane (``TimeLane``).
INTRO_KEYS: Final = ("all", "work", "education", "hobby", "project", "milestone")
#: Outro variants.
OUTRO_KEYS: Final = ("all",)
#: Maximum length of one speech text [characters].
SPEECH_TEXT_MAX_CHARS: Final = 2000
#: ElevenLabs model used when the admin has not chosen another one. ``eleven_v3``
#: understands audio tags such as ``[thoughtful]`` or ``[short pause]`` in the text.
DEFAULT_AUDIO_MODEL: Final = "eleven_v3"
#: Voice settings sent with every request (wave 1: a constant, part of the hash).
#: Accepted by ``eleven_v4`` in production (first run 2026-12-19, listening test passed);
#: changing them changes every hash and regenerates all clips.
DEFAULT_VOICE_SETTINGS: Final[dict[str, Any]] = {
    "stability": 0.5,
    "similarity_boost": 0.75,
    "style": 0.0,
    "use_speaker_boost": True,
}
#: Speaking rate used to estimate the duration of a text [characters per second].
CHARS_PER_SECOND: Final = 15
#: ElevenLabs output format (MP3, 44.1 kHz, 128 kbit/s).
OUTPUT_FORMAT: Final = "mp3_44100_128"
#: Constant bit rate of :data:`OUTPUT_FORMAT` [bit/s].
OUTPUT_BITRATE: Final = 128_000
#: Lifetime of a plan confirmation token [s].
PLAN_TOKEN_MAX_AGE: Final = 900


def estimated_seconds(characters: int) -> float:
    """Estimate the speaking time of a text.

    Args:
        characters: Length of the text [characters].

    Returns:
        ``characters / CHARS_PER_SECOND`` rounded to one decimal [s].
    """
    return round(characters / CHARS_PER_SECOND, 1)


def clip_duration_ms(size: int) -> int:
    """Duration of a clip in :data:`OUTPUT_FORMAT` from its file size.

    The format has a constant bit rate, so ``duration = 8 * size / bitrate``
    (derived here, no external source). Tags and the frame header make the
    result a few milliseconds too long, which is far below what a listener notices.

    Args:
        size: File size [bytes].

    Returns:
        Duration, rounded to whole milliseconds [ms].
    """
    return round(8 * size * 1000 / OUTPUT_BITRATE)
