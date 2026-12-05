"""Tests for the one-page CV design layer: colours, SVG parts, text shortening, adapter."""

from __future__ import annotations

import re
from datetime import date

import pytest

from apps.cv.tests.factories import (
    CertificateFactory,
    EducationFactory,
    ExperienceFactory,
    PersonFactory,
    ProjectFactory,
    SkillCategoryFactory,
    SkillFactory,
    SocialLinkFactory,
    TechnologyFactory,
)
from apps.exports import cv_design

TODAY = date(2026, 12, 4)
COLORS = cv_design.tokens(cv_design.palettes()[cv_design.DEFAULT_PALETTE])


def _station(tag: str, start: float, end: float) -> cv_design.Station:
    return cv_design.Station(tag, tag, start, end)


class TestColours:
    def test_mix_endpoints_and_midpoint(self) -> None:
        assert cv_design.mix("#000000", "#ffffff", 1.0) == "#000000"
        assert cv_design.mix("#000000", "#ffffff", 0.0) == "#ffffff"
        assert cv_design.mix("#000000", "#ffffff", 0.5) == "#808080"

    def test_every_palette_has_all_roles_and_derived_tokens(self) -> None:
        roles = {"accent", "work", "school", "life", "bg", "surface", "ink", "muted"}
        assert cv_design.DEFAULT_PALETTE in cv_design.palettes()
        for palette in cv_design.palettes().values():
            assert set(palette) == roles
            t = cv_design.tokens(palette)
            assert {"accent_soft", "accent_deep", "line", "work_soft", "life_soft"} <= set(t)

    def test_css_vars_uses_dashes(self) -> None:
        css = cv_design.css_vars({"accent_soft": "#111111"})
        assert css == ":root{--accent-soft:#111111;}"


class TestSvg:
    @pytest.mark.parametrize("level", [1, 3, 5])
    def test_signal_colours_exactly_level_bars(self, level: int) -> None:
        svg = str(cv_design.signal(level, "#aa0000", "#cccccc"))
        assert svg.count("#aa0000") == level
        assert svg.count("#cccccc") == 5 - level

    def test_metro_draws_one_tag_per_station_and_today_marker(self) -> None:
        work = [_station("1", 2020, 2026.9), _station("2", 2015, 2019)]
        edu = [_station("a", 2010, 2014)]
        colors = {**COLORS, "accent": "#ff00ff"}
        svg = str(cv_design.metro(work, edu, colors, 176, 2026.9))
        for tag in ("1", "2", "a"):
            assert f">{tag}</text>" in svg
        assert svg.count("#ff00ff") == 1  # today marker

    def test_station_tags_are_centred_in_their_discs(self) -> None:
        """Each tag sits on its disc's centre line; letters get the same optical shift.

        Geometry of the generated SVG only (the glyph shape is the font's); the pilot measured
        the rendered glyphs against the discs.
        """
        work = [_station("1", 2020, 2026.9), _station("2", 2015, 2019), _station("3", 2016, 2018)]
        edu = [_station("a", 2010, 2014), _station("b", 2011, 2013)]
        svg = str(cv_design.metro(work, edu, COLORS, 176, 2026.9))
        discs = re.findall(r'<circle cx="([\d.]+)" cy="([\d.]+)" r="1.8"', svg)
        tags = re.findall(
            r'<text x="([\d.]+)" y="([\d.]+)" font-size="2.5"[^>]*#ffffff[^>]*>(\w)<', svg
        )
        assert len(discs) == len(tags) == 5
        for (cx, cy), (tx, ty, tag) in zip(discs, tags, strict=True):
            assert float(tx) == pytest.approx(float(cx), abs=0.005)  # text-anchor middle
            shift = 0.085 if tag.isalpha() else 0.0
            offset = float(ty) - float(cy)
            assert offset == pytest.approx(2.5 * (0.36 - shift), abs=0.006)

    def test_metro_without_stations_is_empty(self) -> None:
        assert str(cv_design.metro([], [], COLORS, 100, 2025)) == ""

    def test_overlapping_stations_get_separate_tracks(self) -> None:
        items = [_station("1", 2020, 2024), _station("2", 2022, 2026), _station("3", 2027, 2028)]
        assert cv_design._tracks(items) == [0, 1, 0]


class TestText:
    def test_clip_keeps_short_text(self) -> None:
        assert cv_design._clip("Kurz.", 50) == "Kurz."

    def test_clip_prefers_sentence_end(self) -> None:
        text = "Erster Satz ist lang genug. Zweiter Satz folgt danach noch."
        assert cv_design._clip(text, 40) == "Erster Satz ist lang genug."

    def test_clip_falls_back_to_word_with_ellipsis(self) -> None:
        out = cv_design._clip("eins zwei drei vier fünf sechs sieben", 20)
        assert out == "eins zwei drei vier…"

    def test_points_split_markdown_bullets(self) -> None:
        text = "- **Eins** machen\n- Zwei `machen`\n- Drei machen"
        assert cv_design._points(text) == ("Eins machen", "Zwei machen")

    def test_points_split_single_paragraph_into_sentences(self) -> None:
        assert cv_design._points("Erstens. Zweitens. Drittens.") == ("Erstens.", "Zweitens.")

    def test_points_full_keeps_every_line(self) -> None:
        assert cv_design._points("- a\n- b\n- c", full=True) == ("a", "b", "c")

    def test_points_empty(self) -> None:
        assert cv_design._points("") == ()


@pytest.mark.django_db
class TestBuild:
    def _build(self, person, lang: str = "de") -> cv_design.CvDesign:
        return cv_design.build(
            person,
            lang,
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
        )

    def test_experience_numbered_and_ongoing_marked_present(self) -> None:
        person = PersonFactory()
        ExperienceFactory(person=person, start_date=date(2025, 3, 1), end_date=None)
        ExperienceFactory(person=person, start_date=date(2021, 9, 1), end_date=date(2023, 10, 1))
        data = self._build(person)
        assert [j.tag for j in data.experience] == ["1", "2"]
        assert data.experience[0].period == "03/2025 - heute"
        assert data.experience[1].period == "09/2021 - 10/2023"
        assert data.work[0].end > data.work[1].end

    def test_english_labels(self) -> None:
        person = PersonFactory()
        ExperienceFactory(person=person, end_date=None)
        data = self._build(person, "en")
        assert data.experience[0].period.endswith("present")
        assert data.labels["experience"] == "Experience"

    def test_education_lettered_with_year_periods(self) -> None:
        person = PersonFactory()
        EducationFactory(person=person, start_date=date(2018, 9, 1), end_date=date(2021, 6, 1))
        EducationFactory(person=person, start_date=date(2022, 9, 1), end_date=None)
        data = self._build(person)
        assert [j.tag for j in data.education] == ["a", "b"]
        assert [j.period for j in data.education] == ["2022 - heute", "2018 - 2021"]

    def test_unpublished_entries_are_dropped(self) -> None:
        person = PersonFactory()
        ExperienceFactory(person=person, is_published=False)
        EducationFactory(person=person, is_published=False)
        data = self._build(person)
        assert data.experience == ()
        assert data.education == ()

    def test_languages_split_from_skills_and_name_cut_at_dash(self) -> None:
        person = PersonFactory()
        langs = SkillCategoryFactory(slug="languages", name="Languages")
        SkillFactory(category=langs, name="German — native (C2)", level=5)
        other = SkillCategoryFactory(slug="tools", name="Tools")
        SkillFactory(category=other, name="Git", level=4)
        SkillFactory(category=other, name="Hidden", show_in_pdf=False)
        empty = SkillCategoryFactory(slug="empty", name="Empty")
        SkillFactory(category=empty, name="Nope", show_in_pdf=False)
        data = self._build(person)
        assert [r.name for r in data.languages] == ["German"]
        assert [g.name for g in data.skills] == ["Tools"]
        assert [r.name for r in data.skills[0].rows] == ["Git"]

    def test_contact_certificate_and_web(self) -> None:
        person = PersonFactory()
        SocialLinkFactory(person=person, platform="github", url="https://github.com/someone")
        CertificateFactory(person=person, issue_date=date(2023, 5, 1))
        data = self._build(person)
        assert data.github == "github.com/someone"
        assert data.web == "cv.example.test"
        assert data.certificate.endswith("(2023)")

    def test_no_certificate_no_github(self) -> None:
        data = self._build(PersonFactory())
        assert data.certificate == ""
        assert data.github == ""


@pytest.mark.django_db
class TestRenderHtml:
    @pytest.mark.parametrize("design", cv_design.DESIGNS)
    @pytest.mark.parametrize("jobs", [2, 5])
    def test_every_design_renders_name_and_all_jobs(self, design: str, jobs: int) -> None:
        person = PersonFactory()
        for n in range(jobs):
            ExperienceFactory(person=person, role=f"Role{n}", start_date=date(2000 + n, 1, 1))
        EducationFactory(person=person)
        data = cv_design.build(
            person,
            "de",
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
        )
        html = cv_design.render_html(design, data, COLORS, today=TODAY)
        assert person.full_name in html
        assert "--accent:" in html
        for n in range(jobs):
            assert f"Role{n}" in html


@pytest.mark.django_db
class TestFullVariant:
    def test_full_keeps_long_text_and_technologies(self) -> None:
        person = PersonFactory(summary="Satz eins. " * 40)
        exp = ExperienceFactory(person=person, description="Eins. Zwei. Drei. Vier.")
        exp.technologies.add(TechnologyFactory(slug="duckdb", name="DuckDB"))
        EducationFactory(person=person, description="- Thema A\n- Thema B\n- Thema C")
        kwargs = {
            "colors": COLORS,
            "public_url": "https://cv.example.test/",
            "photo_path": None,
            "today": TODAY,
        }
        short = cv_design.build(person, "de", **kwargs)
        full = cv_design.build(person, "de", full=True, **kwargs)
        assert len(full.summary) > len(short.summary)
        assert len(full.experience[0].points) == 4 > len(short.experience[0].points)
        assert full.experience[0].techs == ("DuckDB",)
        assert short.experience[0].techs == ()
        assert full.education[0].points == ("Thema A", "Thema B", "Thema C")
        assert short.education[0].points == ()

    def test_full_html_has_sections_and_footer_string(self) -> None:
        person = PersonFactory()
        ExperienceFactory(person=person, role="RoleX")
        EducationFactory(person=person)
        data = cv_design.build(
            person,
            "en",
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
            full=True,
        )
        html = cv_design.render_html("a", data, COLORS, today=TODAY, variant="full")
        assert "RoleX" in html
        assert "string-set:docname" in html
        assert "break-inside:avoid" in html


@pytest.mark.django_db
class TestProjects:
    def _build(self, person, *, full: bool) -> cv_design.CvDesign:
        return cv_design.build(
            person,
            "de",
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
            full=full,
        )

    def test_only_selected_published_projects_in_admin_order(self) -> None:
        person = PersonFactory()
        ProjectFactory(person=person, name="Zweites", order=2, show_in_pdf=True)
        ProjectFactory(person=person, name="Erstes", order=1, show_in_pdf=True)
        ProjectFactory(person=person, name="Nicht gewaehlt", show_in_pdf=False)
        ProjectFactory(person=person, name="Versteckt", show_in_pdf=True, is_published=False)
        names = [p.name for p in self._build(person, full=True).projects]
        assert names == ["Erstes", "Zweites"]

    def test_explicit_slugs_override_flag_and_keep_given_order(self) -> None:
        person = PersonFactory()
        ProjectFactory(person=person, name="A", slug="a", show_in_pdf=True)
        ProjectFactory(person=person, name="B", slug="b", show_in_pdf=False)
        ProjectFactory(person=person, name="C", slug="c", is_published=False)
        data = cv_design.build(
            person,
            "de",
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
            full=True,
            project_slugs=("b", "a", "c", "missing"),
        )
        assert [p.name for p in data.projects] == ["B", "A"]

    def test_github_repo_is_shown_as_path_with_technologies_and_points(self) -> None:
        person = PersonFactory()
        project = ProjectFactory(
            person=person,
            show_in_pdf=True,
            repo_url="https://github.com/someone/repo/",
            description="- Eins\n- Zwei\n- Drei",
        )
        project.technologies.add(TechnologyFactory(slug="duckdb", name="DuckDB"))
        entry = self._build(person, full=True).projects[0]
        assert (entry.host, entry.repo) == ("GitHub", "github.com/someone/repo")
        assert entry.techs == ("DuckDB",)
        assert entry.points == ("Eins", "Zwei", "Drei")

    def test_web_link_and_no_link(self) -> None:
        person = PersonFactory()
        ProjectFactory(person=person, show_in_pdf=True, url="https://example.test/x", repo_url="")
        ProjectFactory(person=person, show_in_pdf=True, url="", repo_url="", name_de="Deutsch")
        web, plain = self._build(person, full=True).projects
        assert (web.host, web.repo) == ("Web", "example.test/x")
        assert (plain.host, plain.repo) == ("", "")
        assert plain.name == "Deutsch"

    def test_onepager_has_no_projects_and_full_html_lists_them(self) -> None:
        person = PersonFactory()
        ProjectFactory(person=person, name="Mein Repo", show_in_pdf=True)
        assert self._build(person, full=False).projects == ()
        html = cv_design.render_html(
            "a", self._build(person, full=True), COLORS, today=TODAY, variant="full"
        )
        assert "Mein Repo" in html
