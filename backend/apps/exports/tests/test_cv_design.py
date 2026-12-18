"""Tests for the one-page CV design layer: colours, SVG parts, text shortening, adapter."""

from __future__ import annotations

import re
from datetime import date

import pytest

from apps.cv import models
from apps.cv.tests.factories import (
    CertificateFactory,
    ChapterFactory,
    EducationChapterFactory,
    PersonFactory,
    ProjectChapterFactory,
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

    def test_station_tags_follow_the_measured_glyph_offsets(self) -> None:
        """Each tag is placed by its font size and the measured per-glyph correction.

        Geometry of the generated SVG only. The corrections come from rendering the glyphs
        (Inter Bold) and measuring their ink against the disc centres: below 0.05 mm for every
        digit 1-10 and letter a-g.
        """
        work = [_station(str(n), 2000 + n, 2000.5 + n) for n in (1, 2, 10)]
        edu = [_station(c, 1990 + i * 2, 1990.5 + i * 2) for i, c in enumerate("abg")]
        svg = str(cv_design.metro(work, edu, COLORS, 176, 2026.9))
        discs = re.findall(r'<circle cx="([\d.]+)" cy="([\d.]+)" r="2.1"', svg)
        tags = re.findall(
            r'<text x="([\d.]+)" y="([\d.]+)" font-size="([\d.]+)"[^>]*#ffffff[^>]*>(\w+)<', svg
        )
        assert len(discs) == len(tags) == 6
        for (cx, cy), (tx, ty, fs, tag) in zip(discs, tags, strict=True):
            size = float(fs)
            assert size == (
                cv_design.TAG_FONT_SIZE if len(tag) == 1 else cv_design.TAG_FONT_SIZE_WIDE
            )
            dx = cv_design._TAG_DX.get(tag, 0.0)
            assert float(tx) == pytest.approx(float(cx) + size * dx, abs=0.011)
            offset = float(ty) - float(cy)
            expected = size * (0.36 - cv_design._tag_shift(tag))
            assert offset == pytest.approx(expected, abs=0.011)

    def test_two_digit_tag_is_smaller_than_the_disc_allows(self) -> None:
        assert cv_design.TAG_FONT_SIZE_WIDE < cv_design.TAG_FONT_SIZE

    @pytest.mark.parametrize(
        ("tag", "shift"),
        [("5", -0.01), ("a", 0.085), ("b", -0.018), ("g", 0.192), ("j", 0.09)],
    )
    def test_tag_shift_by_glyph_shape(self, tag: str, shift: float) -> None:
        assert cv_design._tag_shift(tag) == shift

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
        ChapterFactory(person=person, start=date(2025, 3, 1), end=None)
        ChapterFactory(person=person, start=date(2021, 9, 1), end=date(2023, 10, 1))
        data = self._build(person)
        assert [j.tag for j in data.experience] == ["1", "2"]
        assert data.experience[0].period == "03/2025 - heute"
        assert data.experience[1].period == "09/2021 - 10/2023"
        assert data.work[0].end > data.work[1].end

    def test_english_labels(self) -> None:
        person = PersonFactory()
        ChapterFactory(person=person, end=None)
        data = self._build(person, "en")
        assert data.experience[0].period.endswith("present")
        assert data.labels["experience"] == "Experience"

    def test_education_lettered_with_year_periods(self) -> None:
        person = PersonFactory()
        EducationChapterFactory(person=person, start=date(2018, 9, 1), end=date(2021, 6, 1))
        EducationChapterFactory(person=person, start=date(2022, 9, 1), end=None)
        data = self._build(person)
        assert [j.tag for j in data.education] == ["a", "b"]
        assert [j.period for j in data.education] == ["2022 - heute", "2018 - 2021"]

    def test_unpublished_entries_are_dropped(self) -> None:
        person = PersonFactory()
        ChapterFactory(person=person, visibility="private")
        EducationChapterFactory(person=person, visibility="private")
        data = self._build(person)
        assert data.experience == ()
        assert data.education == ()

    def test_skill_groups_from_technologies(self) -> None:
        TechnologyFactory(name="Git", category="Tools", show_in_radio=True, level=4, order=2)
        TechnologyFactory(name="NoCat", category="", show_in_radio=True, order=1)
        TechnologyFactory(name="Python", category="Code", show_in_radio=True, order=3)
        TechnologyFactory(name="Make", category="Tools", show_in_radio=True, order=4)
        TechnologyFactory(name="Hidden", category="Tools", show_in_radio=False)
        TechnologyFactory(name="Draft", category="Tools", show_in_radio=True, is_published=False)
        data = self._build(PersonFactory())
        assert [g.name for g in data.skills] == ["Tools", "Code", "Weitere"]
        assert [r.name for r in data.skills[0].rows] == ["Git", "Make"]
        assert [r.name for g in data.skills for r in g.rows] == ["Git", "Make", "Python", "NoCat"]
        assert data.skills[0].rows[0].signal.count('fill="#') >= 5
        assert self._build(PersonFactory(), "en").skills[-1].name == "Other"

    def test_languages_from_language_table(self) -> None:
        models.Language.objects.create(
            name="French", name_de="Franzoesisch", code="fr", cefr="B1", order=2
        )
        models.Language.objects.create(
            name="German", name_de="Deutsch", code="de", cefr="C2", order=1
        )
        data = self._build(PersonFactory())
        assert [r.name for r in data.languages] == ["Deutsch", "Franzoesisch"]
        assert data.skills == ()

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
            ChapterFactory(person=person, title=f"Role{n}", start=date(2000 + n, 1, 1))
        EducationChapterFactory(person=person)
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
        exp = ChapterFactory(person=person, details="Eins. Zwei. Drei. Vier.")
        exp.technologies.add(TechnologyFactory(slug="duckdb", name="DuckDB"))
        EducationChapterFactory(person=person, details="- Thema A\n- Thema B\n- Thema C")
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
        ChapterFactory(person=person, title="RoleX")
        EducationChapterFactory(person=person)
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
class TestHeaderTexts:
    def _build(self, person: models.Person, lang: str = "en") -> cv_design.CvDesign:
        return cv_design.build(
            person,
            lang,
            colors=COLORS,
            public_url="https://cv.example.test/",
            photo_path=None,
            today=TODAY,
        )

    def test_default_claims_without_tagline(self) -> None:
        data = self._build(PersonFactory(tagline="", tagline_de=""))
        assert data.claims == ("driven data engineer", "passionate data scientist")

    def test_tagline_is_split_at_the_middle_dot_and_localised(self) -> None:
        person = PersonFactory(
            tagline="driven data engineer · passionate front end developer",
            tagline_de="engagierter Dateningenieur",
        )
        assert self._build(person).claims == (
            "driven data engineer",
            "passionate front end developer",
        )
        assert self._build(person, "de").claims == ("engagierter Dateningenieur",)

    def test_summary_has_no_markdown_markers(self) -> None:
        person = PersonFactory(summary="_Senior_ *Data* `Engineer` für den Sektor.")
        assert self._build(person).summary == "Senior Data Engineer für den Sektor."

    def test_tagline_length_is_limited(self) -> None:
        field = models.Person._meta.get_field("tagline")
        assert field.max_length == models.TAGLINE_MAX_CHARS == 70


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

    def test_only_selected_exported_projects_in_admin_order(self) -> None:
        person = PersonFactory()
        ProjectChapterFactory(person=person, title="Zweites", order=2, show_in_pdf=True)
        ProjectChapterFactory(person=person, title="Erstes", order=1, show_in_pdf=True)
        ProjectChapterFactory(person=person, title="Nicht gewaehlt", show_in_pdf=False)
        ProjectChapterFactory(person=person, title="Privat", show_in_pdf=True, visibility="private")
        names = [p.name for p in self._build(person, full=True).projects]
        assert names == ["Erstes", "Zweites"]

    def test_explicit_slugs_override_flag_and_keep_given_order(self) -> None:
        person = PersonFactory()
        ProjectChapterFactory(person=person, title="A", slug="a", show_in_pdf=True)
        ProjectChapterFactory(person=person, title="B", slug="b", show_in_pdf=False)
        ProjectChapterFactory(person=person, title="C", slug="c", visibility="private")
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
        project = ProjectChapterFactory(
            person=person,
            show_in_pdf=True,
            repo_url="https://github.com/someone/repo/",
            details="- Eins\n- Zwei\n- Drei",
        )
        project.technologies.add(TechnologyFactory(slug="duckdb", name="DuckDB"))
        entry = self._build(person, full=True).projects[0]
        assert (entry.host, entry.repo) == ("GitHub", "github.com/someone/repo")
        assert entry.techs == ("DuckDB",)
        assert entry.points == ("Eins", "Zwei", "Drei")

    def test_web_link_and_no_link(self) -> None:
        person = PersonFactory()
        ProjectChapterFactory(
            person=person, show_in_pdf=True, url="https://example.test/x", repo_url="", order=1
        )
        ProjectChapterFactory(
            person=person,
            show_in_pdf=True,
            url="",
            repo_url="",
            title_de="Deutsch",
            order=2,
        )
        web, plain = self._build(person, full=True).projects
        assert (web.host, web.repo) == ("Web", "example.test/x")
        assert (plain.host, plain.repo) == ("", "")
        assert plain.name == "Deutsch"

    def test_onepager_has_no_projects_and_full_html_lists_them(self) -> None:
        person = PersonFactory()
        ProjectChapterFactory(person=person, title="Mein Repo", show_in_pdf=True)
        assert self._build(person, full=False).projects == ()
        html = cv_design.render_html(
            "a", self._build(person, full=True), COLORS, today=TODAY, variant="full"
        )
        assert "Mein Repo" in html
