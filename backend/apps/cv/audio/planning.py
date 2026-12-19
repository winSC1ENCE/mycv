"""Generation plan, confirmation token and generation (contract section 5).

A plan lists the approved speech texts without a clip (state ``approved``) in
the enabled languages, with characters, estimated duration and cost. Its token
signs the scope and the sorted hashes; ``generate`` only runs when the token is
valid, the API key and voice are set and the plan is still the same.
"""

from __future__ import annotations

import datetime as dt
import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from time import monotonic
from typing import Any, Final

from django.conf import settings
from django.core import signing
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from apps.cv import models

from . import elevenlabs, state
from .constants import (
    AUDIO_LANGS,
    DEFAULT_VOICE_SETTINGS,
    PLAN_TOKEN_MAX_AGE,
    clip_duration_ms,
    estimated_seconds,
)

logger = logging.getLogger(__name__)

TOKEN_SALT: Final = "mycv.audio.plan"  # noqa: S105 - signing salt, not a secret
NO_API_KEY_DETAIL: Final = (
    "ELEVENLABS_API_KEY is not set on the server: dry run only, nothing was generated."
)
BUSY_DETAIL: Final = "Another generation is running: try again when it has finished."
#: Run time after which an API request starts no further provider call [s]. With one
#: more call of at most ``elevenlabs.TIMEOUT`` (60 s) the request ends before the
#: gunicorn worker timeout (120 s, ``backend/Dockerfile``); the rest is ``remaining``.
API_TIME_BUDGET: Final = 45.0
#: Age after which a generation lock counts as left behind by a killed run [s]. Every
#: item refreshes the lock, and one item takes at most ``elevenlabs.TIMEOUT``.
LOCK_STALE_SECONDS: Final = 3 * elevenlabs.TIMEOUT


@dataclass(frozen=True)
class PlanScope:
    """Optional filters of a plan; None means all.

    Attributes:
        kind: Speech text kind (``chapter``, ``station``, ``intro``, ``outro``).
        chapter_kind: Chapter kind (``work``, ``education``, ...); only chapter texts.
        lang: ``de`` or ``en``.
        speech_text: Id of one speech text (the "generate" button of an entry).
    """

    kind: str | None = None
    chapter_kind: str | None = None
    lang: str | None = None
    speech_text: int | None = None

    def as_dict(self) -> dict[str, str | int | None]:
        """Scope as a JSON-serialisable mapping."""
        return {
            "kind": self.kind,
            "chapter_kind": self.chapter_kind,
            "lang": self.lang,
            "speech_text": self.speech_text,
        }


def scope_errors(scope: PlanScope) -> dict[str, str]:
    """Validate the filter values of a scope.

    Args:
        scope: Requested scope.

    Returns:
        Field name to error message; empty when valid.
    """
    errors: dict[str, str] = {}
    if scope.speech_text is not None and (
        isinstance(scope.speech_text, bool)
        or not isinstance(scope.speech_text, int)
        or scope.speech_text < 1
    ):
        errors["speech_text"] = "Must be a positive integer."
    allowed = {
        "kind": models.SpeechText.Kind.values,
        "chapter_kind": models.Chapter.Kind.values,
        "lang": list(AUDIO_LANGS),
    }
    errors.update(
        {
            name: f"Must be one of {values}."
            for name, values in allowed.items()
            if (value := scope.as_dict()[name]) is not None and value not in values
        }
    )
    return errors


@dataclass(frozen=True)
class PlanItem:
    """One clip to generate."""

    speech_text: models.SpeechText
    text_hash: str

    def as_dict(self) -> dict[str, Any]:
        """JSON form (``AudioPlanItem``)."""
        st = self.speech_text
        return {
            "speech_text_id": st.pk,
            "kind": st.kind,
            "chapter": st.chapter_id,
            "key": st.key,
            "lang": st.lang,
            "label": st.label,
            "characters": len(st.text),
            "text_hash": self.text_hash,
        }


@dataclass(frozen=True)
class Plan:
    """Result of :func:`build_plan`."""

    scope: PlanScope
    voice_id: str
    model: str
    items: list[PlanItem]
    cached: int

    @property
    def hashes(self) -> list[str]:
        """Sorted hashes of the items."""
        return sorted(item.text_hash for item in self.items)

    @property
    def characters(self) -> int:
        """Billed characters of all items."""
        return sum(len(item.speech_text.text) for item in self.items)


def _scoped_texts(person: models.Person, scope: PlanScope) -> list[models.SpeechText]:
    langs = [lang for lang in person.radio_audio_langs if scope.lang in (None, lang)]
    qs = (
        models.SpeechText.objects.filter(status=models.SpeechText.Status.APPROVED, lang__in=langs)
        .exclude(text="")
        .select_related("chapter")
    )
    if scope.kind is not None:
        qs = qs.filter(kind=scope.kind)
    if scope.chapter_kind is not None:
        qs = qs.filter(kind=models.SpeechText.Kind.CHAPTER, chapter__kind=scope.chapter_kind)
    if scope.speech_text is not None:
        qs = qs.filter(pk=scope.speech_text)
    return list(qs)


def build_plan(person: models.Person, scope: PlanScope) -> Plan:
    """Collect the texts that need a clip.

    Texts with the same hash (same words, voice and model) are generated once.

    Args:
        person: Owner whose voice, model and languages are used.
        scope: Filters.

    Returns:
        The plan; also computed while audio is off (generate first, switch on later).
    """
    texts = _scoped_texts(person, scope)
    clips = state.clips_for(texts, person)
    items: list[PlanItem] = []
    seen: set[str] = set()
    cached = 0
    for st in texts:
        current = state.speech_state(st, person, clips)
        if current == state.GENERATED:
            cached += 1
        elif current == state.APPROVED:
            digest = state.current_hash(st, person)
            if digest not in seen:
                seen.add(digest)
                items.append(PlanItem(st, digest))
    return Plan(scope, person.radio_voice_id, person.radio_audio_model, items, cached)


def make_token(plan: Plan) -> str:
    """Sign scope and hashes of ``plan`` (valid :data:`PLAN_TOKEN_MAX_AGE` s)."""
    return signing.dumps({"scope": plan.scope.as_dict(), "hashes": plan.hashes}, salt=TOKEN_SALT)


def read_token(token: str) -> tuple[PlanScope, list[str]]:
    """Verify a plan token.

    Args:
        token: Value from :func:`make_token`.

    Returns:
        Scope and sorted hashes of the confirmed plan.

    Raises:
        GenerateError: ``invalid_token`` when missing, forged, malformed or expired.
    """
    try:
        data = signing.loads(token, salt=TOKEN_SALT, max_age=PLAN_TOKEN_MAX_AGE)
        scope = PlanScope(**data["scope"])
        hashes = [str(h) for h in data["hashes"]]
    except signing.SignatureExpired:
        raise GenerateError(400, "invalid_token", "The plan token has expired.") from None
    except signing.BadSignature, KeyError, TypeError:
        raise GenerateError(400, "invalid_token", "The plan token is invalid.") from None
    return scope, hashes


def plan_payload(plan: Plan) -> dict[str, Any]:
    """JSON form of a plan (``AudioPlan``) including the confirmation token."""
    price: float | None = settings.ELEVENLABS_PRICE_PER_1K_CHARS
    problems = []
    if not plan.voice_id:
        problems.append("no_voice_id")
    key_present = elevenlabs.api_key_present()
    if not key_present:
        problems.append("no_api_key")
    characters = plan.characters
    return {
        "voice_id": plan.voice_id,
        "model": plan.model,
        "settings": dict(DEFAULT_VOICE_SETTINGS),
        "ready": bool(plan.items) and bool(plan.voice_id),
        "problems": problems,
        "api_key_present": key_present,
        "items": [item.as_dict() for item in plan.items],
        "count": len(plan.items),
        "characters": characters,
        "estimated_seconds": estimated_seconds(characters),
        "cached": plan.cached,
        "price_per_1k_chars": price,
        "currency": settings.ELEVENLABS_PRICE_CURRENCY,
        "estimated_cost": None if price is None else round(characters / 1000 * price, 2),
        "token": make_token(plan),
    }


@dataclass
class GenerateError(Exception):
    """Generation refused or failed; ``status`` and ``code`` go to the API answer."""

    status: int
    code: str
    detail: str
    generated: list[dict[str, Any]] = field(default_factory=list)

    def __str__(self) -> str:
        return self.detail

    def as_dict(self) -> dict[str, Any]:
        """JSON body of the error answer."""
        body: dict[str, Any] = {"code": self.code, "detail": self.detail}
        if self.code == "provider_error":
            body["generated"] = self.generated
        return body


@contextmanager
def generation_lock(person: models.Person) -> Iterator[Callable[[], None]]:
    """Hold the generation lock of ``person`` (one run at a time, admin page and CLI).

    The lock is ``Person.radio_audio_generating_since``, claimed with one
    conditional UPDATE, so it also works across worker processes. A lock older
    than :data:`LOCK_STALE_SECONDS` is taken over.

    Args:
        person: Owner of the clips.

    Yields:
        A function that refreshes the lock (call it after every item).

    Raises:
        GenerateError: ``busy`` (409) while another run holds the lock.
    """
    rows = models.Person.objects.filter(pk=person.pk)
    stamp = timezone.now()
    stale = stamp - dt.timedelta(seconds=LOCK_STALE_SECONDS)
    free = Q(radio_audio_generating_since__isnull=True) | Q(radio_audio_generating_since__lt=stale)
    if not rows.filter(free).update(radio_audio_generating_since=stamp):
        raise GenerateError(409, "busy", BUSY_DETAIL)

    def refresh() -> None:
        nonlocal stamp
        now = timezone.now()
        rows.filter(radio_audio_generating_since=stamp).update(radio_audio_generating_since=now)
        stamp = now

    try:
        yield refresh
    finally:
        # Only our own lock: a run that took over a stale lock keeps it.
        rows.filter(radio_audio_generating_since=stamp).update(radio_audio_generating_since=None)


def _store_clip(item: PlanItem, plan: Plan, audio: bytes) -> models.AudioClip:
    """Save a new clip; if another run stored the same hash meanwhile, reuse that one."""
    st = item.speech_text
    clip = models.AudioClip(
        speech_text=st,
        text_hash=item.text_hash,
        text=st.text,
        lang=st.lang,
        voice_id=plan.voice_id,
        model=plan.model,
        settings=dict(DEFAULT_VOICE_SETTINGS),
        characters=len(st.text),
        duration_ms=clip_duration_ms(len(audio)),
    )
    try:
        with transaction.atomic():
            clip.file.save(f"{item.text_hash}.mp3", ContentFile(audio), save=False)
            clip.save()
    except IntegrityError:
        clip.file.delete(save=False)
        return models.AudioClip.objects.get(text_hash=item.text_hash)
    return clip


def generate(
    person: models.Person,
    scope: PlanScope,
    expected: list[str],
    *,
    time_budget: float | None = None,
) -> dict[str, Any]:
    """Generate the clips of a confirmed plan.

    Checks in this order: API key, voice id, lock, unchanged plan; then one
    provider call per item. A clip that already exists for a hash is reused (no
    call). Only one run at a time (:func:`generation_lock`).

    Args:
        person: Owner whose voice and model are used.
        scope: Scope of the confirmed plan.
        expected: Sorted hashes of the confirmed plan.
        time_budget: Run time after which no further item is started [s]; None
            (CLI) runs the whole plan. The first item always runs.

    Returns:
        ``AudioGenerateResult``: ``{"generated": [...], "count", "characters",
        "remaining"}``; ``remaining`` items need a new plan and confirmation.

    Raises:
        GenerateError: ``no_api_key`` / ``no_voice_id`` / ``busy`` /
            ``plan_changed`` (409) or ``provider_error`` (502, with the clips
            generated so far).
    """
    if not elevenlabs.api_key_present():
        raise GenerateError(409, "no_api_key", NO_API_KEY_DETAIL)
    if not person.radio_voice_id:
        raise GenerateError(409, "no_voice_id", "Set a voice id before generating.")
    started = monotonic()
    generated: list[dict[str, Any]] = []
    remaining = 0
    with generation_lock(person) as refresh:
        plan = build_plan(person, scope)
        if plan.hashes != sorted(expected):
            raise GenerateError(409, "plan_changed", "The texts changed: compute the plan again.")
        for position, item in enumerate(plan.items):
            if position and time_budget is not None and monotonic() - started >= time_budget:
                remaining = len(plan.items) - position
                break
            st = item.speech_text
            clip = models.AudioClip.objects.filter(text_hash=item.text_hash).first()
            if clip is None:
                try:
                    audio = elevenlabs.synthesize(
                        st.text,
                        voice_id=plan.voice_id,
                        model=plan.model,
                        settings=DEFAULT_VOICE_SETTINGS,
                    )
                except elevenlabs.ElevenLabsError as exc:
                    logger.warning(
                        "ElevenLabs generation failed",
                        extra={"text_hash": item.text_hash, "status": exc.status},
                    )
                    raise GenerateError(502, "provider_error", str(exc), generated) from None
                clip = _store_clip(item, plan, audio)
            refresh()
            generated.append(
                {
                    "speech_text_id": st.pk,
                    "clip_id": clip.pk,
                    "text_hash": item.text_hash,
                    "characters": clip.characters,
                }
            )
    return {
        "generated": generated,
        "count": len(generated),
        "characters": sum(g["characters"] for g in generated),
        "remaining": remaining,
    }
