import { describe, expect, it } from "vitest";
import poc from "@/radio/fixtures/poc-chapters.json";
import { DEFAULT_PROFILE } from "@/radio/core/profile";
import {
  AXIS_START_YEAR,
  KIND_LANE,
  buildAxis,
  buildRadioModel,
  chapterLine,
  directLane,
  episodeSeq,
  ordOf,
  shortTitleOf,
  stationSeq,
  titleOf,
} from "@/radio/core/mapping";
import type { Chapter, RadioPerson } from "@/radio/types";

const NOW = new Date(2026, 11, 7);
const pocChapters = poc.chapters as unknown as Chapter[];
const pocPerson = poc.person as unknown as RadioPerson;

function mk(over: Partial<Chapter>): Chapter {
  return {
    id: 1,
    kind: "work",
    subtype: "",
    slug: "",
    title: "T",
    title_de: "",
    short_title: "",
    short_title_de: "",
    organisation: "",
    location: "",
    start: "2000-01-01",
    start_precision: "month",
    end: "2001-12-31",
    end_precision: "month",
    summary: "",
    summary_de: "",
    details: "",
    details_de: "",
    visibility: "public",
    technologies: [],
    media: [],
    url: "",
    repo_url: "",
    order: 0,
    ...over,
  } as unknown as Chapter;
}

const person: RadioPerson = {
  full_name: "X",
  title: "",
  title_de: "",
  tagline: "",
  tagline_de: "",
};

function model(chapters: Chapter[], granted = true, lang: "de" | "en" = "de", p = person) {
  return buildRadioModel({ person: p, chapters, accessGranted: granted }, lang, NOW);
}

describe("parity fixture with 22 POC chapters", () => {
  it("has 22 chapters, 7 of them key hobbies", () => {
    expect(pocChapters).toHaveLength(22);
    expect(pocChapters.filter((c) => c.visibility === "key")).toHaveLength(7);
  });

  it("with key: 22 episodes, numbered 1..22, four lanes, hue (i * 47) % 360", () => {
    const m = model(pocChapters, true, "de", pocPerson);
    expect(m.episodes).toHaveLength(22);
    expect(m.episodes.map((e) => e.num)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    expect(m.episodes.map((e) => e.hue).slice(0, 4)).toEqual([0, 47, 94, 141]);
    expect(m.lanes).toEqual(["work", "education", "hobby"]);
    const ords = m.episodes.map((e) => e.ord);
    expect([...ords].sort((a, b) => a - b)).toEqual(ords);
    expect(m.episodes[0]?.title).toBe("Grundschule");
    expect(m.episodes.at(-1)?.chapter.id).toBe(22);
    expect(m.axis).toEqual({ y0: 1984, y1: 2027, ticks: [1990, 2000, 2010, 2020] });
  });

  it("without key: key chapters are missing in list, numbering, duration and lanes", () => {
    const withKey = model(pocChapters, true, "de", pocPerson);
    const without = model(pocChapters, false, "de", pocPerson);
    expect(without.episodes).toHaveLength(15);
    expect(without.episodes.every((e) => e.chapter.visibility === "public")).toBe(true);
    expect(without.episodes.map((e) => e.num)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(without.lanes).toEqual(["work", "education"]);
    const total = (m: typeof withKey): number => m.episodes.reduce((a, e) => a + e.dur, 0);
    expect(total(without)).toBeLessThan(total(withKey));
    expect(without.episodes.some((e) => e.lane === "hobby")).toBe(false);
  });

  it("filters key chapters even when the server sent them", () => {
    const m = model(pocChapters, false);
    expect(m.episodes.some((e) => e.chapter.visibility === "key")).toBe(false);
  });

  it("builds the six stations with POC frequencies and German lines", () => {
    const m = model(pocChapters, true, "de", pocPerson);
    expect(m.stations.map((s) => s.name)).toEqual([
      "Rolle",
      "Stack",
      "Erfahrung",
      "Bildung",
      "Sprachen",
      "Kontakt",
    ]);
    expect(m.stations.map((s) => s.frequency)).toEqual([90.1, 93.7, 97.3, 100.9, 103.5, 106.3]);
    expect(m.stations[0]?.pos).toBeCloseTo(2.6 / 20.5, 10);
    const lines = m.stations.map((s) => s.line);
    expect(lines[0]).toBe("Die Rolle: Senior Data-Platform Engineer, Universitätsspital Zürich.");
    expect(lines[1]).toBe("Der Werkzeugkasten: Python, PySpark, T SQL und Airflow.");
    expect(lines[2]).toBe(
      "Die Erfahrung: aktuell Senior Data-Platform Engineer, Universitätsspital Zürich, seit November 2023.",
    );
    expect(lines[4]).toBe("Die Sprachen: Deutsch, Englisch und Französisch.");
    expect(lines[5]).toBe("Der Kontakt: per E-Mail oder über die Links.");
    expect(m.stations[1]?.teaser).toBe("Python · PySpark · T-SQL");
    expect(m.stations[4]?.teaser).toBe("DE C2 · EN B2 · FR B1");
    expect(m.stations.every((s) => s.dur >= 6000 && s.dur <= 10500)).toBe(true);
  });

  it("derives station texts in English", () => {
    const m = model(pocChapters, true, "en", pocPerson);
    expect(m.stations[0]?.line.startsWith("The role: ")).toBe(true);
    expect(m.stations[3]?.line).toContain("The education: among others");
    expect(m.stations[4]?.line).toBe("The languages: German, English and French.");
  });

  it("episode lines follow the POC pattern", () => {
    const m = model(pocChapters, true, "de", pocPerson);
    const byId = (id: number): string => m.episodes.find((e) => e.id === id)?.line ?? "";
    expect(byId(1)).toBe("Grundschule, von 1984 bis 1993.");
    expect(byId(21)).toBe(
      "Senior Data-Platform Engineer bei Universitätsspital Zürich, seit November 2023.",
    );
    expect(byId(6)).toBe("Berufsmaturität, von 1997 bis 1998.");
    const en = model(pocChapters, true, "en", pocPerson);
    expect(en.episodes.find((e) => e.id === 21)?.line).toBe(
      "Senior Data-Platform Engineer at Universitätsspital Zürich, since November 2023.",
    );
  });
});

describe("axis", () => {
  it("starts at 1984 and ends at the year after today", () => {
    expect(buildAxis([], NOW)).toEqual({ y0: 1984, y1: 2027, ticks: [1990, 2000, 2010, 2020] });
    expect(AXIS_START_YEAR).toBe(1984);
  });

  it("moves y0 to an earlier start (1982) and recomputes the ticks", () => {
    const axis = buildAxis([mk({ start: "1982-01-01" }), mk({ start: null })], NOW);
    expect(axis.y0).toBe(1982);
    expect(axis.ticks).toEqual([1990, 2000, 2010, 2020]);
    const old = buildAxis([mk({ start: "1971-03-01" })], NOW);
    expect(old.ticks).toEqual([1980, 1990, 2000, 2010, 2020]);
    const m = model([mk({ start: "1982-01-01", kind: "work" })]);
    expect(m.axis.y0).toBe(1982);
    expect(m.episodes[0]?.geo.a).toBe(0);
  });

  it("uses the running year for y1", () => {
    expect(buildAxis([], new Date(2030, 0, 1)).y1).toBe(2031);
  });

  it("converts dates to ord", () => {
    expect(ordOf("2000-07-15")).toBe(2000.5);
    expect(ordOf("x")).toBeNull();
  });
});

describe("lanes: milestone and project table", () => {
  const rows: [Partial<Chapter>, string][] = [
    [{ kind: "work" }, "work"],
    [{ kind: "education" }, "education"],
    [{ kind: "hobby" }, "hobby"],
    [{ kind: "project", subtype: "woodwork" }, "project"],
    [{ kind: "project", subtype: "code" }, "project"],
    [{ kind: "project", subtype: "" }, "project"],
    [{ kind: "milestone", subtype: "award" }, "milestone"],
    [{ kind: "milestone" }, "milestone"],
  ];
  it.each(rows)("%j -> %s", (over, lane) => {
    expect(directLane(mk(over) as Chapter)).toBe(lane);
    expect(model([mk({ ...over, id: 9 })]).episodes[0]?.lane).toBe(lane);
  });

  it("exports the tables", () => {
    expect(KIND_LANE.education).toBe("education");
    expect(directLane({ kind: "milestone", subtype: "award" })).toBe("milestone");
  });

  it("puts every milestone on its own lane, whatever chapters are nearby", () => {
    const chapters = [
      mk({ id: 1, kind: "work", start: "2010-01-01", end: "2012-12-31" }),
      mk({ id: 2, kind: "education", start: "2015-01-01", end: "2018-12-31" }),
      mk({ id: 10, kind: "milestone", subtype: "award", start: "2017-06-01", end: null }),
      mk({ id: 11, kind: "milestone", start: "2011-06-01", end: null }),
      mk({ id: 12, kind: "milestone" }),
    ];
    const eps = model(chapters).episodes;
    for (const id of [10, 11, 12]) {
      const e = eps.find((x) => x.id === id);
      expect(e?.lane).toBe("milestone");
      expect(e?.point).toBe(true);
    }
    expect(eps.find((x) => x.id === 1)?.lane).toBe("work");
    expect(model(chapters).lanes).toEqual(["work", "education", "milestone"]);
  });

  it("shows only the start date of a milestone, even with a stale end", () => {
    const base = { id: 3, kind: "milestone" as const, subtype: "award" };
    const day = { start_precision: "day" as const };
    const open = model([mk({ ...base, ...day, start: "1976-11-11", end: null })]).episodes[0];
    expect(open?.range).toBe("11. November 1976");
    expect(open?.line).not.toMatch(/seit|heute/);
    expect(open?.line).toContain("11. November 1976");
    expect(open?.durationText).toBeNull();
    const stale = model([mk({ ...base, ...day, start: "1976-11-11", end: "1980-01-31" })])
      .episodes[0];
    expect(stale?.range).toBe("11. November 1976");
    expect(stale?.line).not.toContain("1980");
    const year = model([mk({ ...base, start: "1976-01-01", start_precision: "year" })]).episodes[0];
    expect(year?.range).toBe("1976");
  });

  it("draws milestones as points and keeps bars at least 1.2 percent wide", () => {
    const m = model([
      mk({ id: 1, kind: "milestone", start: "2005-01-01", end: null }),
      mk({ id: 2, kind: "work", start: "2005-01-01", end: "2005-01-31" }),
    ]);
    const point = m.episodes.find((e) => e.id === 1);
    const bar = m.episodes.find((e) => e.id === 2);
    expect(point?.point).toBe(true);
    expect((point?.geo.b ?? 0) - (point?.geo.a ?? 0)).toBeCloseTo(0.02);
    expect(point?.durationText).toBeNull();
    expect(bar?.point).toBe(false);
    expect((bar?.geo.b ?? 0) - (bar?.geo.a ?? 0)).toBeGreaterThanOrEqual(0.012);
  });

  it("draws a hobby with a period as a line, an open end runs to today (#169)", () => {
    const m = model([
      mk({ id: 1, kind: "hobby", start: "2010-01-01", end: "2012-12-31" }),
      mk({ id: 2, kind: "hobby", start: "2015-01-01", end: null }),
      mk({ id: 3, kind: "hobby", start: null, end: null }),
    ]);
    const closed = m.episodes.find((e) => e.id === 1);
    expect(closed?.point).toBe(false);
    expect((closed?.geo.b ?? 0) - (closed?.geo.a ?? 0)).toBeGreaterThan(0.05);
    const open = m.episodes.find((e) => e.id === 2);
    expect(open?.point).toBe(false);
    expect(open?.geo.b).toBeCloseTo(1, 1);
    expect(m.episodes.find((e) => e.id === 3)?.point).toBe(true);
  });

  it("packs overlapping bars of a lane into sub-tracks, stable and per lane (#169)", () => {
    const m = model([
      mk({ id: 1, kind: "work", start: "2010-01-01", end: "2014-12-31" }),
      mk({ id: 2, kind: "work", start: "2012-01-01", end: "2013-12-31" }),
      mk({ id: 3, kind: "work", start: "2013-01-01", end: "2016-12-31" }),
      mk({ id: 4, kind: "work", start: "2017-01-01", end: "2018-12-31" }),
      mk({ id: 5, kind: "education", start: "2010-01-01", end: "2018-12-31" }),
      mk({ id: 6, kind: "milestone", start: "2012-06-01", end: null }),
    ]);
    const by = (id: number) => m.episodes.find((e) => e.id === id);
    expect([1, 2, 3, 4].map((id) => by(id)?.track)).toEqual([0, 1, 2, 0]);
    expect([1, 2, 3, 4].map((id) => by(id)?.tracks)).toEqual([3, 3, 3, 3]);
    expect(by(5)).toMatchObject({ track: 0, tracks: 1 });
    expect(by(6)).toMatchObject({ track: 0, tracks: 1 });
  });

  it("keeps touching bars on one track", () => {
    const m = model([
      mk({ id: 1, kind: "work", start: "2010-01-01", end: "2010-12-31" }),
      mk({ id: 2, kind: "work", start: "2011-01-01", end: "2012-12-31" }),
    ]);
    expect(m.episodes.map((e) => e.tracks)).toEqual([1, 1]);
  });

  it("places hobbies without start deterministically at the end of the lane", () => {
    const chapters = [
      mk({ id: 5, kind: "hobby", start: null, end: null }),
      mk({ id: 4, kind: "hobby", start: null, end: "1988-12-31", end_precision: "year" }),
      mk({ id: 1, kind: "work", start: "2020-01-01", end: null }),
    ];
    const a = model(chapters).episodes;
    const b = model([...chapters].reverse()).episodes;
    expect(a.map((e) => [e.id, e.ord])).toEqual(b.map((e) => [e.id, e.ord]));
    const undated = a.filter((e) => e.chapter.start === null);
    expect(undated.every((e) => e.point && e.ord > 2020)).toBe(true);
    expect(a.at(-1)?.id).toBe(4);
    expect(undated[1]?.range).toBe("bis 1988");
    expect(undated[0]?.range).toBe("heute");
    expect(undated[1]?.line).toBe("T, bis 1988.");
    expect(undated[0]?.line).toBe("T.");
    expect(undated[0]?.months).toBeNull();
  });
});

describe("titles, ranges and precision", () => {
  it("shows the year only for precision year, in range and duration", () => {
    const m = model([
      mk({
        kind: "hobby",
        start: "1985-01-01",
        start_precision: "year",
        end: "1985-12-31",
        end_precision: "year",
      }),
    ]);
    expect(m.episodes[0]?.range).toBe("1985");
    expect(m.episodes[0]?.months).toBe(12);
    expect(m.episodes[0]?.durationText).toBe("1 Jahr");
  });

  it("formats day precision and an open end", () => {
    const m = model([mk({ start: "2023-11-04", start_precision: "day", end: null })]);
    expect(m.episodes[0]?.range).toBe("4. November 2023 - heute");
    expect(
      model([mk({ start: "2023-11-04", start_precision: "day", end: null })], true, "en")
        .episodes[0]?.range,
    ).toBe("4 November 2023 - present");
  });

  it("derives the short title: short_title, work organisation, else title", () => {
    expect(shortTitleOf(mk({ short_title: "ABB", organisation: "ABB Schweiz" }), "en")).toBe("ABB");
    expect(shortTitleOf(mk({ short_title_de: "Kurz", short_title: "Short" }), "de")).toBe("Kurz");
    expect(shortTitleOf(mk({ kind: "work", organisation: "Firma AG", title: "Role" }), "en")).toBe(
      "Firma AG",
    );
    expect(
      shortTitleOf(mk({ kind: "education", organisation: "Uni", title: "Degree" }), "en"),
    ).toBe("Degree");
    expect(titleOf(mk({ title: "EN", title_de: "DE" }), "de")).toBe("DE");
    expect(titleOf(mk({ title: "EN", title_de: "" }), "de")).toBe("EN");
  });

  it("display shows role and short title for work, the title otherwise", () => {
    const m = model([
      mk({ id: 1, kind: "work", title: "Role", short_title: "ACME" }),
      mk({ id: 2, kind: "education", title: "Degree", start: "1990-01-01", end: "1992-12-31" }),
    ]);
    expect(m.episodes.find((e) => e.id === 1)?.display).toBe("Role, ACME");
    expect(m.episodes.find((e) => e.id === 2)?.display).toBe("Degree");
  });

  it("adds the institution to an education line unless the title has it", () => {
    expect(chapterLine(mk({ kind: "education", title: "MAS", organisation: "BFH" }), "en")).toBe(
      "MAS, BFH, from 2000 to 2001.",
    );
    expect(
      chapterLine(mk({ kind: "education", title: "Uni Bern Master", organisation: "Uni" }), "en"),
    ).toBe("Uni Bern Master, from 2000 to 2001.");
    expect(
      chapterLine(
        mk({
          kind: "work",
          title: "Dev",
          organisation: "ACME (X)",
          start: "2000-02-01",
          end: "2000-05-31",
        }),
        "en",
      ),
    ).toBe("Dev at ACME, from February to May 2000.");
    expect(chapterLine(mk({ kind: "work", title: "Dev", organisation: "" }), "en")).toBe(
      "Dev, from 2000 to 2001.",
    );
  });
});

describe("stations without data", () => {
  it("handles an empty chapter list and missing contact data", () => {
    const m = model([], true, "de");
    expect(m.episodes).toEqual([]);
    expect(m.lanes).toEqual([]);
    expect(m.stations).toHaveLength(6);
    expect(m.stations[0]?.teaser).toBe("Keine Angaben");
    expect(m.stations[2]?.teaser).toBe("Keine Angaben");
    expect(m.stations[3]?.teaser).toBe("Keine Angaben");
    expect(m.stations[5]?.line).toBe("Der Kontakt: Platzhalter, die Links folgen noch.");
    expect(m.stations[5]?.teaser).toBe("Platzhalter");
    expect(m.stations.every((s) => s.line.length > 0)).toBe(true);
  });

  it("uses only the role when the work chapter has no organisation", () => {
    const m = model([mk({ kind: "work", title: "Solo", organisation: "" })], true, "de");
    expect(m.stations[0]?.line).toBe("Die Rolle: Solo.");
    expect(m.stations[2]?.line).toBe("Die Erfahrung: aktuell Solo, seit Januar 2000.");
    const edu = model([mk({ kind: "education", title: "Kurs", organisation: "" })]);
    expect(edu.stations[3]?.line).toBe("Die Bildung: unter anderem Kurs, von 2000 bis 2001.");
  });

  it("offers contact with links only", () => {
    const p: RadioPerson = { ...person, links: [{ label: "L", url: "https://example.org" }] };
    expect(model([], true, "de", p).stations[5]?.line).toBe(
      "Der Kontakt: per E-Mail oder über die Links.",
    );
  });

  it("builds player sequences", () => {
    const m = model(pocChapters, true, "de", pocPerson);
    expect(stationSeq(m.stations)).toHaveLength(6);
    expect(stationSeq(m.stations)[0]).toEqual({ id: "role", dur: m.stations[0]?.dur, year: 0 });
    const seq = episodeSeq(m.episodes);
    expect(seq[0]).toEqual({ id: 1, dur: m.episodes[0]?.dur, year: 1984 });
    expect(DEFAULT_PROFILE.skills.length).toBeGreaterThan(0);
  });
});
