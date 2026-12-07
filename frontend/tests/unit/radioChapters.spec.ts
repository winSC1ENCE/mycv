import { describe, expect, it } from "vitest";
import fixture from "@/radio/fixtures/chapters.json";
import {
  activeLanes,
  chapterShortTitle,
  chapterTitle,
  filterVisible,
  formatChapterRange,
  formatPrecise,
  groupByLane,
  laneOf,
  sortChapters,
} from "@/radio/chapters";
import type { Chapter } from "@/radio/types";

const chapters = fixture.chapters as unknown as Chapter[];
const labels = { present: "bis heute", until: "bis" };

function make(over: Partial<Chapter>): Chapter {
  return { ...chapters[0], ...over } as Chapter;
}

describe("fixture", () => {
  it("covers all kinds, precisions and edge cases", () => {
    expect(chapters.length).toBeGreaterThanOrEqual(12);
    expect(new Set(chapters.map((c) => c.kind))).toEqual(
      new Set(["work", "education", "hobby", "project", "milestone"]),
    );
    const precisions = new Set(chapters.flatMap((c) => [c.start_precision, c.end_precision]));
    expect(precisions).toEqual(new Set(["year", "month", "day"]));
    expect(chapters.some((c) => c.end === null)).toBe(true);
    expect(chapters.some((c) => c.kind === "hobby" && c.start === null)).toBe(true);
    expect(chapters.some((c) => c.visibility === "key")).toBe(true);
  });
});

describe("laneOf / groupByLane", () => {
  it("maps each kind to its own lane", () => {
    expect(laneOf({ kind: "work" })).toBe("work");
    expect(laneOf({ kind: "education" })).toBe("education");
    expect(laneOf({ kind: "hobby" })).toBe("hobby");
    expect(laneOf({ kind: "project" })).toBe("project");
    expect(laneOf({ kind: "milestone" })).toBe("milestone");
  });

  it("groups chapters and lists only non-empty lanes in fixed order", () => {
    const only = [make({ id: 1, kind: "hobby" }), make({ id: 2, kind: "work" })];
    expect(groupByLane(only).hobby.map((c) => c.id)).toEqual([1]);
    expect(activeLanes(only)).toEqual(["work", "hobby"]);
    expect(activeLanes([])).toEqual([]);
  });
});

describe("filterVisible", () => {
  it("hides key chapters without access", () => {
    expect(filterVisible(chapters, false).every((c) => c.visibility === "public")).toBe(true);
    expect(filterVisible(chapters, true)).toHaveLength(chapters.length);
  });
});

describe("sortChapters", () => {
  it("sorts by order, then start descending, and does not mutate", () => {
    const input = [
      make({ id: 1, order: 1, start: "2020-01-01" }),
      make({ id: 2, order: 0, start: "2010-01-01" }),
      make({ id: 3, order: 0, start: "2015-06-01" }),
    ];
    const copy = [...input];
    expect(sortChapters(input).map((c) => c.id)).toEqual([3, 2, 1]);
    expect(input).toEqual(copy);
  });

  it("puts chapters without start last within the same order", () => {
    const sorted = sortChapters([
      make({ id: 1, start: null }),
      make({ id: 2, start: "1990-01-01" }),
      make({ id: 3, start: null }),
    ]);
    expect(sorted.map((c) => c.id)).toEqual([2, 1, 3]);
  });

  it("is stable for mixed precision: ongoing first, then id", () => {
    const sorted = sortChapters([
      make({ id: 5, start: "2020-01-01", start_precision: "year", end: "2021-12-31" }),
      make({ id: 4, start: "2020-01-01", start_precision: "day", end: null }),
      make({ id: 3, start: "2020-01-01", start_precision: "month", end: "2021-12-31" }),
    ]);
    expect(sorted.map((c) => c.id)).toEqual([4, 3, 5]);
  });
});

describe("formatPrecise", () => {
  it("formats by precision", () => {
    expect(formatPrecise("1998-03-04", "year")).toBe("1998");
    expect(formatPrecise("1998-03-04", "month")).toBe("03/1998");
    expect(formatPrecise("1998-03-04", "day")).toBe("04.03.1998");
  });

  it("returns malformed input unchanged", () => {
    expect(formatPrecise("nope", "day")).toBe("nope");
  });
});

describe("formatChapterRange", () => {
  const base = { start_precision: "month", end_precision: "month" } as const;

  it("shows 'present' label when end is null", () => {
    expect(formatChapterRange({ ...base, start: "2023-11-01", end: null }, labels)).toBe(
      "11/2023 - bis heute",
    );
    expect(
      formatChapterRange(
        { ...base, start: "2023-11-01", end: null },
        { present: "present", until: "until" },
      ),
    ).toBe("11/2023 - present");
  });

  it("shows a closed range", () => {
    expect(
      formatChapterRange(
        { start: "1982-01-01", start_precision: "year", end: "1988-12-31", end_precision: "year" },
        labels,
      ),
    ).toBe("1982 - 1988");
  });

  it("collapses identical start and end", () => {
    expect(
      formatChapterRange(
        { start: "1994-01-01", start_precision: "year", end: "1994-12-31", end_precision: "year" },
        labels,
      ),
    ).toBe("1994");
  });

  it("handles a missing start", () => {
    expect(formatChapterRange({ ...base, start: null, end: "1988-12-31" }, labels)).toBe(
      "bis 12/1988",
    );
    expect(formatChapterRange({ ...base, start: null, end: null }, labels)).toBe("bis heute");
  });
});

describe("localized titles", () => {
  it("falls back to English when the German text is empty", () => {
    const c = make({
      title: "A",
      title_de: "",
      short_title: "",
      short_title_de: "",
      organisation: "",
    });
    expect(chapterTitle(c, "de")).toBe("A");
    expect(chapterTitle({ ...c, title_de: "B" }, "de")).toBe("B");
    expect(chapterTitle({ ...c, title_de: "B" }, "en")).toBe("A");
    expect(chapterShortTitle(c, "de")).toBe("A");
    expect(chapterShortTitle({ ...c, organisation: "Org" }, "en")).toBe("Org");
    expect(chapterShortTitle({ ...c, short_title_de: "K", short_title: "S" }, "de")).toBe("K");
  });
});
