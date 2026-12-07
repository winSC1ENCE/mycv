"""Tests for ``chapters`` in ``GET /api/cv/`` (contract: docs/concept/api-chapters.md)."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.cv import models

from .factories import MediaAssetFactory, PersonFactory, TechnologyFactory

P = models.Chapter.Visibility
R = models.ChapterMedia.Role


@pytest.fixture()
def person(db: None) -> models.Person:
    return PersonFactory()


@pytest.fixture()
def token(person: models.Person) -> str:
    key = models.AccessKey.objects.create(
        person=person, label="t", expires_at=timezone.now() + dt.timedelta(hours=1)
    )
    return str(key.token)


def chapter(person: models.Person, title: str, **kw: Any) -> models.Chapter:
    kw.setdefault("kind", "work")
    kw.setdefault("start", dt.date(2020, 1, 1))
    return models.Chapter.objects.create(person=person, title=title, **kw)


def get(params: dict[str, str] | None = None) -> dict[str, Any]:
    resp = APIClient().get("/api/cv/", params or {})
    assert resp.status_code == 200
    data: dict[str, Any] = resp.json()
    return data


def titles(data: dict[str, Any]) -> list[str]:
    return [c["title"] for c in data["chapters"]]


def test_visibility_matrix(person: models.Person, token: str) -> None:
    chapter(person, "pub", visibility=P.PUBLIC)
    chapter(person, "key", visibility=P.KEY)
    chapter(person, "priv", visibility=P.PRIVATE)
    chapter(person, "draft", visibility=P.PUBLIC, is_published=False)
    assert titles(get()) == ["pub"]
    assert titles(get({"key": "wrong"})) == ["pub"]
    assert sorted(titles(get({"key": token}))) == ["key", "pub"]


def test_media_matrix(person: models.Person, token: str) -> None:
    ch = chapter(person, "k", visibility=P.KEY)
    pub = chapter(person, "p", visibility=P.PUBLIC)
    for target in (ch, pub):
        for i, role in enumerate((R.COVER, R.ATTACHMENT, R.GALLERY)):
            models.ChapterMedia.objects.create(
                chapter=target, media=MediaAssetFactory(), role=role, order=i
            )
    anon = {c["title"]: c["media"] for c in get()["chapters"]}
    assert set(anon) == {"p"}
    urls = {m["role"]: m["url"] for m in anon["p"]}
    assert urls["cover"] and urls["attachment"] is None and urls["gallery"] is None
    granted = {c["title"]: c["media"] for c in get({"key": token})["chapters"]}
    assert all(m["url"] for m in granted["p"] + granted["k"])
    # cover of a public chapter: plain URL; everything else signed (no access key in URL)
    assert "?sig=" not in next(m["url"] for m in granted["p"] if m["role"] == "cover")
    assert all("?sig=" in m["url"] for m in granted["k"])
    assert all(m["url"].count("?sig=") == 1 for m in granted["p"] if m["role"] != "cover")
    assert not any("key=" in m["url"] for m in granted["p"] + granted["k"])
    assert [m["role"] for m in granted["k"]] == ["cover", "attachment", "gallery"]
    assert set(granted["k"][0]) == {"id", "role", "kind", "url", "alt_text"}


def test_private_chapter_media_url_is_signed_for_admin_only(person: models.Person) -> None:
    ch = chapter(person, "priv", visibility=P.PRIVATE)
    link = models.ChapterMedia.objects.create(chapter=ch, media=MediaAssetFactory(), role=R.COVER)
    from apps.cv.chapters_api import ChapterMediaSerializer

    denied = ChapterMediaSerializer(link, context={"access_granted": False}).data["url"]
    granted = ChapterMediaSerializer(link, context={"access_granted": True}).data["url"]
    assert denied is None
    assert "?sig=" in granted


def test_media_unpublished_and_empty_file(person: models.Person, token: str) -> None:
    ch = chapter(person, "p")
    off = MediaAssetFactory(is_published=False)
    models.ChapterMedia.objects.create(chapter=ch, media=off, role=R.COVER)
    models.ChapterMedia.objects.create(
        chapter=ch, media=MediaAssetFactory(), role=R.COVER, is_published=False
    )
    empty = MediaAssetFactory()
    models.MediaAsset.objects.filter(pk=empty.pk).update(file="")
    models.ChapterMedia.objects.create(chapter=ch, media=empty, role=R.COVER)
    media = get({"key": token})["chapters"][0]["media"]
    assert [(m["id"], m["url"]) for m in media] == [(empty.pk, None)]


def test_fields_precision_and_null(person: models.Person) -> None:
    tech = TechnologyFactory(name="Python", slug="python")
    ch = chapter(
        person,
        "Football",
        kind="hobby",
        start=None,
        start_precision="year",
        end=dt.date(1988, 6, 1),
        end_precision="year",
    )
    ch.technologies.add(tech)
    work = chapter(person, "w", start=dt.date(2023, 11, 1), end=None, order=1)
    data = get()["chapters"]
    hobby = data[0]
    assert hobby["start"] is None and hobby["end"] == "1988-12-31"
    assert hobby["end_precision"] == "year" and hobby["visibility"] == "public"
    assert hobby["technologies"] == [{"slug": "python", "name": "Python"}]
    assert data[1]["id"] == work.pk and data[1]["end"] is None
    assert set(hobby) == {
        "id", "kind", "subtype", "slug", "title", "title_de", "short_title", "short_title_de",
        "organisation", "location", "start", "start_precision", "end", "end_precision",
        "summary", "summary_de", "details", "details_de", "visibility", "technologies",
        "media", "url", "repo_url", "order",
    }  # fmt: skip


def test_sorting(person: models.Person) -> None:
    chapter(person, "b-old", start=dt.date(2000, 1, 1))
    chapter(person, "a-new", start=dt.date(2010, 1, 1))
    chapter(person, "c-null", kind="hobby", start=None)
    chapter(person, "z-order", order=5, start=dt.date(2030, 1, 1))
    assert titles(get()) == ["a-new", "b-old", "c-null", "z-order"]


def test_only_own_person(person: models.Person) -> None:
    chapter(PersonFactory(slug="other"), "foreign")
    assert get()["chapters"] == []


def test_query_count_constant(person: models.Person, token: str) -> None:
    def count() -> int:
        with CaptureQueriesContext(connection) as ctx:
            get({"key": token})
        return len(ctx)

    chapter(person, "first")
    baseline = count()
    for i in range(6):
        ch = chapter(person, f"c{i}", visibility=P.KEY if i % 2 else P.PUBLIC)
        ch.technologies.add(TechnologyFactory(name=f"T{i}", slug=f"t{i}"))
        models.ChapterMedia.objects.create(chapter=ch, media=MediaAssetFactory(), role=R.GALLERY)
    assert count() == baseline


def test_legacy_lists_unchanged(person: models.Person) -> None:
    data = get()
    for key in ("experiences", "educations", "projects", "timeline_entries", "certificates"):
        assert data[key] == []
    assert data["chapters"] == []


def test_admin_shows_private_not_drafts(person: models.Person) -> None:
    chapter(person, "pub")
    chapter(person, "key", visibility=P.KEY)
    chapter(person, "priv", visibility=P.PRIVATE)
    chapter(person, "draft", is_published=False)
    user = get_user_model().objects.create_user("adm", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user)
    resp = client.get("/api/admin/cv/")
    assert sorted(c["title"] for c in resp.json()["chapters"]) == ["key", "priv", "pub"]
    assert titles(get()) == ["pub"]


def test_schema_has_chapters(db: None) -> None:
    resp = APIClient().get("/api/schema/", {"format": "json"})
    assert resp.status_code == 200
    assert "Chapter" in resp.content.decode()


def test_slug_is_delivered_for_projects(person: models.Person) -> None:
    chapter(person, "My Tool", kind="project", start=dt.date(2024, 1, 1), visibility="public")
    chapter(person, "Job", order=1)
    data = get()["chapters"]
    assert [c["slug"] for c in data] == ["my-tool", ""]
