"""Audio U5: the Django admin keeps the review rule and removes clip files."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from django.test import Client
from django.utils import timezone

from apps.cv import models

from .factories import AudioClipFactory, SpeechTextFactory

pytestmark = pytest.mark.django_db

ADMIN = "/django-admin/cv"


@pytest.fixture(autouse=True)
def media_root(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture()
def admin_client() -> Client:
    user = get_user_model().objects.create_superuser("root", password="x")
    client = Client()
    client.force_login(user)
    return client


def _form(st: models.SpeechText, **changes: str) -> dict[str, str]:
    data = {"kind": st.kind, "chapter": "", "key": st.key, "lang": st.lang, "text": st.text}
    data.update(changes)
    return data


def _approved() -> models.SpeechText:
    st = SpeechTextFactory(kind="station", key="role", lang="de", text="Alt.")
    st.status = models.SpeechText.Status.APPROVED
    st.approved_at = timezone.now()
    st.save()
    return st


def test_speech_text_status_fields_are_read_only(admin_client: Client) -> None:
    st = _approved()
    page = admin_client.get(f"{ADMIN}/speechtext/{st.pk}/change/")
    assert page.status_code == 200
    form = page.context["adminform"].form
    assert "text" in form.fields
    assert not {"status", "approved_at", "approved_source_hash"} & set(form.fields)
    # A forged status in the POST is ignored.
    resp = admin_client.post(
        f"{ADMIN}/speechtext/{st.pk}/change/", _form(st, status="draft", approved_at="")
    )
    assert resp.status_code == 302
    st.refresh_from_db()
    assert st.status == models.SpeechText.Status.APPROVED and st.approved_at is not None


def test_speech_text_new_text_goes_back_to_draft(admin_client: Client) -> None:
    st = _approved()
    st.approved_source_hash = "x" * 64
    st.save()
    resp = admin_client.post(f"{ADMIN}/speechtext/{st.pk}/change/", _form(st, text="Neu."))
    assert resp.status_code == 302
    st.refresh_from_db()
    assert (st.text, st.status, st.approved_at, st.approved_source_hash) == (
        "Neu.",
        models.SpeechText.Status.DRAFT,
        None,
        "",
    )


def test_speech_text_other_change_keeps_approval(admin_client: Client) -> None:
    st = _approved()
    resp = admin_client.post(f"{ADMIN}/speechtext/{st.pk}/change/", _form(st, key="stack"))
    assert resp.status_code == 302
    st.refresh_from_db()
    assert (st.key, st.status) == ("stack", models.SpeechText.Status.APPROVED)


def test_audio_clip_is_read_only(admin_client: Client) -> None:
    clip = AudioClipFactory(text="Hallo.")
    assert admin_client.get(f"{ADMIN}/audioclip/add/").status_code == 403
    page = admin_client.get(f"{ADMIN}/audioclip/{clip.pk}/change/")
    assert page.status_code == 200 and page.context["has_change_permission"] is False
    resp = admin_client.post(
        f"{ADMIN}/audioclip/{clip.pk}/change/", {"text": "Anders.", "text_hash": "f" * 64}
    )
    assert resp.status_code == 403
    clip.refresh_from_db()
    assert clip.text == "Hallo."


def test_audio_clip_bulk_delete_removes_files(admin_client: Client, media_root: Path) -> None:
    clips = [AudioClipFactory(file__data=b"ID3") for _ in range(2)]
    paths = [media_root / clip.file.name for clip in clips]
    assert all(p.exists() for p in paths)
    resp = admin_client.post(
        f"{ADMIN}/audioclip/",
        {
            "action": "delete_selected",
            "_selected_action": [str(c.pk) for c in clips],
            "post": "yes",
        },
    )
    assert resp.status_code == 302
    assert not models.AudioClip.objects.exists()
    assert not any(p.exists() for p in paths)
