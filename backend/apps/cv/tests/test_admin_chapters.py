"""Tests for the staff-only chapter admin API (``/api/admin/chapters/``)."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.cv import models

from .factories import MediaAssetFactory, PersonFactory, TechnologyFactory

URL = "/api/admin/chapters/"


@pytest.fixture()
def person(db: None) -> models.Person:
    return PersonFactory()


@pytest.fixture()
def staff() -> APIClient:
    user = get_user_model().objects.create_user("boss", password="x", is_staff=True)
    client = APIClient()
    client.force_authenticate(user)
    return client


def payload(**kw: Any) -> dict[str, Any]:
    data: dict[str, Any] = {"kind": "work", "title": "Engineer", "start": "2020-01-01"}
    data.update(kw)
    return data


def make(person: models.Person, **kw: Any) -> models.Chapter:
    kw.setdefault("kind", "work")
    kw.setdefault("title", "T")
    kw.setdefault("start", dt.date(2020, 1, 1))
    return models.Chapter.objects.create(person=person, **kw)


def test_requires_staff(person: models.Person) -> None:
    make(person)
    anon = APIClient()
    assert anon.get(URL).status_code in (401, 403)
    assert anon.post(URL, payload(), format="json").status_code in (401, 403)
    user = get_user_model().objects.create_user("u", password="x")
    plain = APIClient()
    plain.force_authenticate(user)
    assert plain.get(URL).status_code == 403
    assert plain.delete(f"{URL}1/").status_code == 403


def test_create_read_and_person(person: models.Person, staff: APIClient) -> None:
    tech = TechnologyFactory()
    resp = staff.post(
        URL,
        payload(
            technology_ids=[tech.id],
            visibility="private",
            is_published=False,
            show_in_pdf=True,
            legacy_model="x",
            legacy_id=5,
            person=999,
            end="2021-03-05",
            end_precision="month",
        ),
        format="json",
    )
    assert resp.status_code == 201, resp.content
    body = resp.json()
    assert body["visibility"] == "private"
    assert body["is_published"] is False
    assert body["technology_ids"] == [tech.id]
    assert body["technologies"] == [{"slug": tech.slug, "name": tech.name}]
    assert body["end"] == "2021-03-31"
    assert body["legacy_model"] == "" and body["legacy_id"] is None
    chapter = models.Chapter.objects.get(pk=body["id"])
    assert chapter.person == person and chapter.show_in_pdf


def test_create_without_person_fails(db: None, staff: APIClient) -> None:
    resp = staff.post(URL, payload(), format="json")
    assert resp.status_code == 400


def test_hobby_without_start(person: models.Person, staff: APIClient) -> None:
    resp = staff.post(URL, {"kind": "hobby", "title": "Chess"}, format="json")
    assert resp.status_code == 201
    assert resp.json()["start"] is None


@pytest.mark.parametrize(
    ("data", "field"),
    [
        ({"start": None}, "start"),
        ({"kind": "milestone", "subtype": "code"}, "subtype"),
        ({"kind": "project", "subtype": "award"}, "subtype"),
        ({"subtype": "code"}, "subtype"),
        ({"end": "2019-12-31"}, "end"),
        ({"start_precision": "week"}, "start_precision"),
        ({"end_precision": "decade"}, "end_precision"),
        ({"visibility": "secret"}, "visibility"),
        ({"technology_ids": [99999]}, "technology_ids"),
        ({"kind": "nope"}, "kind"),
    ],
)
def test_validation(person: models.Person, staff: APIClient, data: dict[str, Any], field: str):
    resp = staff.post(URL, payload(**data), format="json")
    assert resp.status_code == 400
    assert field in resp.json()


def test_valid_subtypes(person: models.Person, staff: APIClient) -> None:
    for kind, sub in [("milestone", "award"), ("project", "woodwork"), ("milestone", "")]:
        assert staff.post(URL, payload(kind=kind, subtype=sub), format="json").status_code == 201


def test_patch_uses_instance_values(person: models.Person, staff: APIClient) -> None:
    chapter = make(person, kind="project", subtype="code")
    detail = f"{URL}{chapter.id}/"
    assert staff.patch(detail, {"title": "New"}, format="json").status_code == 200
    assert staff.patch(detail, {"kind": "work"}, format="json").status_code == 400
    assert staff.patch(detail, {"end": "2019-01-01"}, format="json").status_code == 400
    resp = staff.patch(detail, {"end": "2021-02-03", "end_precision": "year"}, format="json")
    assert resp.json()["end"] == "2021-12-31"
    hobby = make(person, kind="hobby", start=None)
    assert staff.patch(f"{URL}{hobby.id}/", {"title": "x"}, format="json").status_code == 200


def test_put_get_detail_and_delete(person: models.Person, staff: APIClient) -> None:
    chapter = make(person)
    detail = f"{URL}{chapter.id}/"
    resp = staff.put(detail, payload(title="Replaced", order=3), format="json")
    assert resp.status_code == 200 and resp.json()["title"] == "Replaced"
    assert staff.get(detail).json()["order"] == 3
    assert staff.delete(detail).status_code == 204
    assert staff.get(detail).status_code == 404


def test_delete_with_media_conflicts(person: models.Person, staff: APIClient) -> None:
    chapter = make(person)
    asset = MediaAssetFactory()
    models.ChapterMedia.objects.create(chapter=chapter, media=asset, role="attachment")
    assert staff.delete(f"{URL}{chapter.id}/").status_code == 409
    body = staff.get(f"{URL}{chapter.id}/").json()
    assert body["media"][0]["role"] == "attachment"


def test_list_filters_and_order(person: models.Person, staff: APIClient) -> None:
    make(person, title="a", kind="work", visibility="public", order=1)
    make(person, title="b", kind="hobby", start=None, visibility="private", order=0)
    make(person, title="c", kind="work", visibility="key", is_published=False, order=2)
    data = staff.get(URL).json()
    assert [c["title"] for c in data["results"]] == ["b", "a", "c"]
    assert [c["title"] for c in staff.get(URL, {"kind": "hobby"}).json()["results"]] == ["b"]
    by_vis = staff.get(URL, {"visibility": "key"}).json()["results"]
    assert [c["title"] for c in by_vis] == ["c"]


def test_openapi_schema_lists_endpoint(db: None) -> None:
    resp = APIClient().get("/api/schema/", {"format": "json"})
    assert resp.status_code == 200
    assert "/api/admin/chapters/{id}/" in resp.json()["paths"]


def test_slug_read_write_and_generated(person: models.Person, staff: APIClient) -> None:
    given = staff.post(URL, payload(kind="project", title="Tool", slug="my-tool"))
    assert given.status_code == 201 and given.json()["slug"] == "my-tool"
    generated = staff.post(URL, payload(kind="project", title="Tool"))
    assert generated.json()["slug"] == "tool"
    again = staff.post(URL, payload(kind="project", title="Tool"))
    assert again.json()["slug"] == "tool-2"
    work = staff.post(URL, payload(title="Plain"))
    assert work.json()["slug"] == ""


def test_slug_validation(person: models.Person, staff: APIClient) -> None:
    make(person, kind="project", title="A", slug="taken")
    other = make(person, kind="project", title="B", slug="b")
    dup = staff.post(URL, payload(kind="project", slug="taken"))
    assert dup.status_code == 400 and "slug" in dup.json()
    bad = staff.post(URL, payload(kind="project", slug="Not a slug!"))
    assert bad.status_code == 400 and "slug" in bad.json()
    clash = staff.patch(f"{URL}{other.pk}/", {"slug": "taken"}, format="json")
    assert clash.status_code == 400 and "slug" in clash.json()
    same = staff.patch(f"{URL}{other.pk}/", {"slug": "b"}, format="json")
    assert same.status_code == 200
    renamed = staff.patch(f"{URL}{other.pk}/", {"slug": "c"}, format="json")
    assert renamed.json()["slug"] == "c"
