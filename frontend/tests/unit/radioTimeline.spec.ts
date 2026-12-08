import { describe, expect, it } from "vitest";
import fixture from "@/radio/fixtures/chapters.json";
import { buildTimeline, clockYear, filterByLanes, rovingIndex, yearOf } from "@/radio/timeline";
import type { Chapter, Lane } from "@/radio/types";

const chapters = fixture.chapters as unknown as Chapter[];

describe("timeline logic", () => {
  it("reads the year of an ISO date", () => {
    expect(yearOf("1998-03-04")).toBe(1998);
    expect(yearOf(null)).toBeNull();
    expect(yearOf("abcd")).toBeNull();
  });

  it("splits dated and undated, newest first, ongoing first on ties", () => {
    const { dated, undated } = buildTimeline(chapters);
    expect(undated.map((i) => i.chapter.id)).toEqual([8]);
    const starts = dated.map((i) => i.chapter.start);
    expect(starts).toEqual([...starts].sort().reverse());
    const a = { ...chapters[0], id: 100, start: "2020-01-01", end: "2021-01-01" } as Chapter;
    const b = { ...chapters[0], id: 101, start: "2020-01-01", end: null } as Chapter;
    const c = { ...chapters[0], id: 102, start: "2020-01-01", end: "2022-01-01" } as Chapter;
    const d = { ...chapters[0], id: 99, start: "2020-01-01", end: "2022-01-01" } as Chapter;
    expect(buildTimeline([a, c, b, d]).dated.map((i) => i.chapter.id)).toEqual([101, 99, 102, 100]);
  });

  it("filters by lane and may return nothing", () => {
    expect(filterByLanes(chapters, new Set<Lane>(["hobby"])).every((c) => c.kind === "hobby")).toBe(
      true,
    );
    expect(filterByLanes(chapters, new Set<Lane>())).toEqual([]);
  });

  it("picks the clock year", () => {
    const { dated, undated } = buildTimeline(chapters);
    expect(clockYear(null, dated)).toBe(dated[0]?.year);
    expect(clockYear(dated[1] ?? null, dated)).toBe(dated[1]?.year);
    expect(clockYear(null, [])).toBeNull();
    const noStart = { ...undated[0]!, chapter: { ...undated[0]!.chapter, end: "1990-05-05" } };
    expect(clockYear(noStart, dated)).toBe(1990);
    expect(clockYear(undated[0] ?? null, dated)).toBeNull();
  });

  it("moves the roving index", () => {
    expect(rovingIndex("ArrowDown", 0, 3)).toBe(1);
    expect(rovingIndex("ArrowDown", 2, 3)).toBe(0);
    expect(rovingIndex("ArrowUp", 0, 3)).toBe(2);
    expect(rovingIndex("Home", 2, 3)).toBe(0);
    expect(rovingIndex("End", 0, 3)).toBe(2);
    expect(rovingIndex("a", 0, 3)).toBeNull();
    expect(rovingIndex("Home", 0, 0)).toBeNull();
  });
});
