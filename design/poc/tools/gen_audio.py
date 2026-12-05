"""Generate the Radio Mischler announcer clips with the ElevenLabs voice Charlie.

Reads audio/manifest.json (next to this tools folder) and writes one mp3 per entry
to the path given by its "file" field, relative to the concepts-v6 folder.
Existing files are skipped unless --force is given.

The API key is read from the environment variable ELEVENLABS_API_KEY only.
It is never printed and never written to disk.

Usage:
    python3 tools/gen_audio.py --dry-run             # list clips and character total, no network
    read -s ELEVENLABS_API_KEY; export ELEVENLABS_API_KEY
    python3 tools/gen_audio.py                       # asks y/N, then generates missing clips
    python3 tools/gen_audio.py --lang de --yes       # only German, no question
    python3 tools/gen_audio.py --force               # overwrite existing clips

References:
    ElevenLabs API reference, "Text to speech" (POST /v1/text-to-speech/{voice_id})
    and "List voices" (GET /v1/voices), https://elevenlabs.io/docs/api-reference
    (written from memory, same approach as design/tts-test/tts_test.py, not verified
    against the live docs in this session).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

API_BASE = "https://api.elevenlabs.io/v1"
ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "audio" / "manifest.json"

# Lower stability = more expressive, higher style = more exaggerated delivery ("radio" stage).
RADIO_SETTINGS: dict[str, object] = {
    "stability": 0.25,
    "similarity_boost": 0.75,
    "style": 0.7,
    "use_speaker_boost": True,
    "speed": 1.08,
}


@dataclass(frozen=True)
class Settings:
    """Generator settings.

    Attributes:
        voice_name: Name of the ElevenLabs voice to look up [Dimensionless].
        model: ElevenLabs model id [Dimensionless].
        voice_settings: voice_settings sent with each request [Dimensionless].
        output_format: Audio output format string [Dimensionless].
    """

    voice_name: str = "Charlie"
    model: str = "eleven_multilingual_v2"
    voice_settings: dict[str, object] | None = None
    output_format: str = "mp3_44100_128"


@dataclass(frozen=True)
class Clip:
    """One clip from the manifest.

    Attributes:
        lang: Language code, "de" or "en" [Dimensionless].
        file: Output path relative to the concepts-v6 folder [Dimensionless].
        text: Text to speak [Dimensionless].
        kind: "chapter", "transition" or "greeting" [Dimensionless].
    """

    lang: str
    file: str
    text: str
    kind: str


def api_request(
    path: str, api_key: str, body: dict[str, object] | None = None
) -> bytes:
    """Call the ElevenLabs API.

    Args:
        path: Path below the API base, e.g. "/voices" [Dimensionless].
        api_key: API key sent in the xi-api-key header [Dimensionless].
        body: JSON body for a POST request, or None for GET [Dimensionless].

    Returns:
        Raw response bytes.

    Raises:
        RuntimeError: On an HTTP error, with status and a short body excerpt.
    """
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"xi-api-key": api_key, "Accept": "*/*"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(
        API_BASE + path, data=data, headers=headers, method="POST" if data else "GET"
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310
            return bytes(response.read())
    except urllib.error.HTTPError as error:
        excerpt = error.read().decode("utf-8", "replace")[:300]
        raise RuntimeError(f"HTTP {error.code} for {path}: {excerpt}") from error


def find_voice_id(api_key: str, name: str) -> str:
    """Look up a voice id by (case-insensitive) name.

    Args:
        api_key: ElevenLabs API key [Dimensionless].
        name: Voice name to find, e.g. "Charlie" [Dimensionless].

    Returns:
        The voice_id of the first voice whose name contains the given name.

    Raises:
        RuntimeError: If no voice matches.
    """
    payload = json.loads(api_request("/voices", api_key))
    for item in payload.get("voices", []):
        if name.lower() in str(item.get("name", "")).lower():
            return str(item["voice_id"])
    raise RuntimeError(f"No voice named {name!r} found in this account.")


def synthesize(api_key: str, voice_id: str, text: str, settings: Settings) -> bytes:
    """Synthesize one text.

    Args:
        api_key: ElevenLabs API key [Dimensionless].
        voice_id: Voice identifier [Dimensionless].
        text: Text to speak [Dimensionless].
        settings: Model, voice settings and output format [Dimensionless].

    Returns:
        MP3 audio bytes.
    """
    body: dict[str, object] = {"text": text, "model_id": settings.model}
    if settings.voice_settings:
        body["voice_settings"] = settings.voice_settings
    return api_request(
        f"/text-to-speech/{voice_id}?output_format={settings.output_format}",
        api_key,
        body,
    )


def load_clips(lang: str | None) -> list[Clip]:
    """Read the manifest.

    Args:
        lang: Only keep this language, or None for all [Dimensionless].

    Returns:
        Clips in manifest order.
    """
    raw = json.loads(MANIFEST.read_text(encoding="utf-8"))
    clips = [
        Clip(str(x["lang"]), str(x["file"]), str(x["text"]), str(x["kind"]))
        for x in raw
    ]
    return [c for c in clips if lang is None or c.lang == lang]


def main() -> int:
    """Run the generator.

    Returns:
        Process exit code.
    """
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--lang", choices=["de", "en"], help="only this language")
    parser.add_argument("--force", action="store_true", help="overwrite existing files")
    parser.add_argument(
        "--dry-run", action="store_true", help="list clips and characters, no network"
    )
    parser.add_argument("--yes", action="store_true", help="do not ask for confirmation")
    parser.add_argument("--voice", default="Charlie", help="voice name to look up")
    args = parser.parse_args()

    settings = Settings(voice_name=args.voice, voice_settings=RADIO_SETTINGS)
    clips = load_clips(args.lang)
    todo = [c for c in clips if args.force or not (ROOT / c.file).exists()]
    skipped = len(clips) - len(todo)
    characters = sum(len(c.text) for c in todo)

    for clip in todo:
        print(f"{'would write' if args.dry_run else 'queued'}: {clip.file} ({len(clip.text)} chars)")
    print(
        f"{len(todo)} clips to generate, {skipped} existing skipped, "
        f"about {characters} characters (roughly credits)."
    )
    if args.dry_run:
        return 0
    if not todo:
        return 0

    api_key = os.environ.get("ELEVENLABS_API_KEY", "")
    if not api_key:
        print("ELEVENLABS_API_KEY is not set. See the usage in the file header.")
        return 1
    if not args.yes and input("Generate now? [y/N] ").strip().lower() != "y":
        print("Aborted.")
        return 0

    try:
        voice_id = find_voice_id(api_key, settings.voice_name)
    except RuntimeError as error:
        print(f"error: {error}")
        return 1
    failures = 0
    for clip in todo:
        target = ROOT / clip.file
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            target.write_bytes(synthesize(api_key, voice_id, clip.text, settings))
        except RuntimeError as error:
            failures += 1
            print(f"failed {clip.file}: {error}")
            continue
        print(f"ok {clip.file}")
    print(f"done, {failures} failed.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
