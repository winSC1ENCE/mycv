import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FakeClock, realClock } from "@/radio/core/clock";
import { DUR_MAX_MS, DUR_MIN_MS, mmss, restMs } from "@/radio/core/duration";
import { allLanes, filterEpisodes, reselect, toggleLane } from "@/radio/core/filter";
import {
  approxMinutes,
  dec,
  durationText,
  formatDate,
  monthsBetween,
  parseIso,
} from "@/radio/core/format";
import { clamp, easeInOutQuad } from "@/radio/core/math";
import { pickEpisode } from "@/radio/core/pick";
import { rollSteps } from "@/radio/core/roll";
import { speakList, speakable, stripParens } from "@/radio/core/speakable";
import { msg } from "@/radio/core/text";
import type { Episode, TimeLane } from "@/radio/core/types";
import { WARP_HOLD_MS, WARP_STEP_MS, warpTarget } from "@/radio/core/warp";
import domainDe from "@/radio/locales/domain.de.json";
import domainEn from "@/radio/locales/domain.en.json";

const NOW = new Date(2026, 11, 7);

describe("format", () => {
  it("formats decimals with comma (de) or point (en)", () => {
    expect(dec(90.1, "de")).toBe("90,1");
    expect(dec(90.1, "en")).toBe("90.1");
    expect(dec(106, "de")).toBe("106,0");
  });

  it("shows only the year for precision year", () => {
    expect(formatDate("1998-01-01", "year", "de")).toBe("1998");
    expect(formatDate("1998-12-31", "year", "en")).toBe("1998");
  });

  it("formats month and day precision per language", () => {
    expect(formatDate("1998-03-01", "month", "de")).toBe("März 1998");
    expect(formatDate("1998-03-01", "month", "en")).toBe("March 1998");
    expect(formatDate("1998-03-04", "day", "de")).toBe("4. März 1998");
    expect(formatDate("1998-03-04", "day", "en")).toBe("4 March 1998");
    expect(formatDate("garbage", "day", "en")).toBe("garbage");
  });

  it("parses ISO dates", () => {
    expect(parseIso("2021-02-03")).toEqual({ year: 2021, month: 2, day: 3 });
    expect(parseIso(null)).toBeNull();
    expect(parseIso("x")).toBeNull();
  });

  it("counts months inclusive, until today for end null", () => {
    expect(monthsBetween("1984-08-01", "1993-07-31", NOW)).toBe(108);
    expect(monthsBetween("2026-12-01", null, NOW)).toBe(1);
    expect(monthsBetween("2023-11-01", null, NOW)).toBe(38);
    expect(monthsBetween(null, null, NOW)).toBeNull();
    expect(monthsBetween("2020-05-01", "2020-01-31", NOW)).toBe(1);
  });

  it("writes durations with plural", () => {
    expect(durationText(1, "de")).toBe("1 Monat");
    expect(durationText(5, "de")).toBe("5 Monate");
    expect(durationText(12, "de")).toBe("1 Jahr");
    expect(durationText(30, "de")).toBe("2 Jahre 6 Monate");
    expect(durationText(13, "en")).toBe("1 yr 1 month");
    expect(durationText(24, "en")).toBe("2 yrs");
  });

  it("rounds the approximate show length up to one minute", () => {
    expect(approxMinutes(54000, "de")).toBe("ca. 1 Min.");
    expect(approxMinutes(180000, "en")).toBe("approx. 3 min");
    expect(approxMinutes(0, "de")).toBe("ca. 1 Min.");
    expect(approxMinutes(150000, "de")).toBe("ca. 3 Min.");
  });
});

describe("duration helpers", () => {
  it("formats m:ss", () => {
    expect(mmss(0)).toBe("0:00");
    expect(mmss(65400)).toBe("1:05");
    expect(mmss(-5)).toBe("0:00");
  });

  it("sums the rest of the show", () => {
    expect(restMs([6000, 7000, 8000], 0, 1000)).toBe(5000 + 15000);
    expect(restMs([6000], 0, 9999)).toBe(0);
    expect(restMs([], 3, 0)).toBe(0);
    expect(DUR_MIN_MS).toBe(6000);
    expect(DUR_MAX_MS).toBe(10500);
  });
});

describe("math", () => {
  it("clamps and eases", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(easeInOutQuad(0)).toBe(0);
    expect(easeInOutQuad(0.5)).toBe(0.5);
    expect(easeInOutQuad(1)).toBe(1);
    expect(easeInOutQuad(0.25)).toBeCloseTo(0.125);
  });
});

describe("filter automaton", () => {
  const seq = (...a: TimeLane[][]): Set<TimeLane> => new Set(a[0]);
  it("goes all -> only k -> k off -> all", () => {
    let s = allLanes();
    expect([...s]).toEqual(["work", "education", "hobby", "project", "milestone"]);
    s = toggleLane(s, "hobby");
    expect([...s]).toEqual(["hobby"]);
    s = toggleLane(s, "hobby");
    expect(s.size).toBe(5);
  });

  it("switches to another lane with one tap: single selection", () => {
    let s = toggleLane(allLanes(), "work");
    s = toggleLane(s, "education");
    expect([...s]).toEqual(["education"]);
    s = toggleLane(new Set<TimeLane>(["work", "education"]), "work");
    expect([...s]).toEqual(["work"]);
    expect(seq(["work"]).size).toBe(1);
  });

  it("does not mutate the input", () => {
    const a = new Set<TimeLane>(["work", "education"]);
    toggleLane(a, "work");
    expect(a.size).toBe(2);
  });

  const mk = (id: number, lane: TimeLane, ord: number): Episode =>
    ({ id, lane, ord }) as unknown as Episode;
  it("filters episodes and reselects the nearest in time", () => {
    const eps = [mk(1, "work", 1990), mk(2, "hobby", 1995), mk(3, "work", 2000)];
    const work = filterEpisodes(eps, new Set<TimeLane>(["work"]));
    expect(work.map((e) => e.id)).toEqual([1, 3]);
    expect(reselect(work, 3, 2000, 1984)).toBe(1);
    expect(reselect(work, 2, 1995, 1984)).toBe(0);
    expect(reselect(work, null, null, 1999)).toBe(1);
    expect(reselect([], 1, 1990, 1984)).toBe(0);
  });
});

describe("pick", () => {
  const ep = (id: number, lane: TimeLane, a: number, b: number): Episode =>
    ({ id, lane, geo: { a, b }, track: 0, tracks: 1 }) as unknown as Episode;
  const seq = [ep(1, "work", 0.1, 0.4), ep(2, "work", 0.5, 0.9), ep(3, "education", 0.2, 0.3)];
  const at = (x: number, y: number): number | undefined =>
    pickEpisode(seq, { x, y, width: 100, rowHeight: 32 })?.id;

  it("takes the lane from the row and the nearest range", () => {
    expect(at(20, 5)).toBe(1);
    expect(at(80, 10)).toBe(2);
    expect(at(46, 10)).toBe(2);
    expect(at(25, 40)).toBe(3);
  });

  it("falls back to the whole sequence for an empty lane and clamps", () => {
    expect(at(25, 70)).toBe(3);
    expect(at(-50, 500)).toBe(1);
    expect(at(500, 0)).toBe(2);
  });

  it("picks the sub-track under the pointer for overlapping bars (#169)", () => {
    const sub = (id: number, a: number, b: number, track: number): Episode =>
      ({ id, lane: "work", geo: { a, b }, track, tracks: 2 }) as unknown as Episode;
    const two = [sub(1, 0.1, 0.8, 0), sub(2, 0.3, 0.6, 1)];
    // Row 0 (32 px): centre 16 px, pitch min(6.5, 25) = 6.5 px.
    const at2 = (y: number): number | undefined =>
      pickEpisode(two, { x: 45, y, width: 100, rowHeight: 32 })?.id;
    expect(at2(12)).toBe(1);
    expect(at2(20)).toBe(2);
    expect(pickEpisode(two, { x: 20, y: 20, width: 100, rowHeight: 32 })?.id).toBe(1);
    // A narrow row squeezes the pitch: (24 - 5 - 2) / 1 = 17 > 6.5, so 6.5 px still.
    expect(pickEpisode(two, { x: 45, y: 14, width: 100, rowHeight: 24, barHeight: 6 })?.id).toBe(2);
  });

  it("prefers the narrower range on a tie and handles empty input", () => {
    const tie = [ep(1, "work", 0.1, 0.9), ep(2, "work", 0.3, 0.5)];
    expect(pickEpisode(tie, { x: 40, y: 0, width: 100, rowHeight: 32 })?.id).toBe(2);
    expect(pickEpisode([], { x: 1, y: 1, width: 100, rowHeight: 32 })).toBeNull();
    expect(pickEpisode(seq, { x: 1, y: 1, width: 0, rowHeight: 32 })).toBeNull();
  });
});

describe("roll steps", () => {
  it("rolls in at most 7 steps over the duration", () => {
    const s = rollSteps(1990, 2010, 380, false);
    expect(s).toHaveLength(7);
    expect(s[6]).toEqual({ value: 2010, at: 380 });
    expect(s[0]?.at).toBeCloseTo(380 / 7);
  });

  it("uses one step per year for short distances", () => {
    expect(rollSteps(2000, 2003, 300, false).map((s) => s.value)).toEqual([2001, 2002, 2003]);
    expect(rollSteps(2003, 2000, 300, false).map((s) => s.value)).toEqual([2002, 2001, 2000]);
  });

  it("is instant for reduce, same year or no time", () => {
    const instant = [{ value: 2000, at: 0 }];
    expect(rollSteps(1990, 2000, 380, true)).toEqual(instant);
    expect(rollSteps(2000, 2000, 380, false)).toEqual(instant);
    expect(rollSteps(1990, 2000, 0, false)).toEqual(instant);
  });
});

describe("warp targets", () => {
  const years = [1984, 1993, 1997, 2012, 2021];
  it("forward: first chapter from the year on", () => {
    expect(warpTarget(years, 1990, 1)).toBe(1);
    expect(warpTarget(years, 1997, 1)).toBe(2);
    expect(warpTarget(years, 2026, 1)).toBe(4);
  });
  it("backward: last chapter up to the year", () => {
    expect(warpTarget(years, 2000, -1)).toBe(2);
    expect(warpTarget(years, 1990, -1)).toBe(0);
    expect(warpTarget(years, 1900, -1)).toBe(0);
  });
  it("returns -1 for an empty sequence; constants match the POC", () => {
    expect(warpTarget([], 2000, 1)).toBe(-1);
    expect(WARP_HOLD_MS).toBe(420);
    expect(WARP_STEP_MS).toBe(60);
  });
});

describe("speakable text", () => {
  it("cleans titles like the POC", () => {
    expect(speakable("Humanmedizin (studies)", "de")).toBe("Humanmedizin");
    expect(speakable("B.Sc. Mikrotechnik / Medizintechnik", "de")).toBe(
      "Bachelor of Science Mikrotechnik und Medizintechnik",
    );
    expect(speakable("MAS Data Science", "en")).toBe("Master of Advanced Studies Data Science");
    expect(speakable("Sr. Data-Platform Engineer", "en")).toBe("Senior Data-Platform Engineer");
    expect(speakable("Kurs (online)", "en")).toBe("Kurs, online");
    expect(speakable("T-SQL", "en")).toBe("T SQL");
    expect(stripParens("Universitätsspital Zürich (USZ)")).toBe("Universitätsspital Zürich");
  });

  it("lists with a final and", () => {
    expect(speakList([], "de")).toBe("");
    expect(speakList(["a"], "de")).toBe("a");
    expect(speakList(["a", "b", "c"], "de")).toBe("a, b und c");
    expect(speakList(["a", "b"], "en")).toBe("a and b");
  });
});

describe("message lookup", () => {
  it("returns the path for unknown keys and fills parameters", () => {
    expect(msg("de", "does.not.exist")).toBe("does.not.exist");
    expect(msg("de", "stations")).toBe("stations");
    expect(msg("de", "line.whenSince", { from: "2000" })).toBe("seit 2000");
    expect(msg("en", "months.0")).toBe("January");
    expect(msg("en", "months.99")).toBe("months.99");
    expect(msg("de", "unit.year", {}, 0)).toBe("0 Jahre");
    expect(msg("de", "present", {}, 3)).toBe("heute");
  });
});

function keyShape(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(keyShape);
  if (typeof node === "object" && node !== null) {
    return Object.fromEntries(
      Object.entries(node)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, keyShape(v)]),
    );
  }
  return typeof node;
}

describe("locales", () => {
  it("has the same keys in de and en", () => {
    expect(keyShape(domainDe)).toEqual(keyShape(domainEn));
    expect(Object.keys(domainDe)).toEqual(["radiodomain"]);
  });

  it("has no empty message", () => {
    const empty: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (typeof node === "string") {
        if (node === "") empty.push(path);
      } else if (typeof node === "object" && node !== null) {
        for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
      }
    };
    walk(domainDe, "de");
    walk(domainEn, "en");
    expect(empty).toEqual([]);
  });
});

describe("clock", () => {
  it("runs timers, intervals and frames in order and clears them", () => {
    const c = new FakeClock();
    const log: string[] = [];
    c.setTimeout(() => log.push("t100"), 100);
    const iv = c.setInterval(() => log.push("i60"), 60);
    c.requestFrame((now) => log.push(`f${now}`));
    const dropped = c.setTimeout(() => log.push("never"), 50);
    c.clearTimeout(dropped);
    c.advance(130);
    c.clearInterval(iv);
    expect(log).toEqual(["f16", "i60", "t100", "i60"]);
    expect(c.now()).toBe(130);
    const g = c.requestFrame(() => log.push("g"));
    c.cancelFrame(g);
    c.advance(1000);
    expect(log).not.toContain("g");
    expect(c.pending).toBe(0);
  });

  it("the real clock exposes the browser primitives", () => {
    expect(typeof realClock.now()).toBe("number");
    const h = realClock.setTimeout(() => undefined, 1000);
    realClock.clearTimeout(h);
    const i = realClock.setInterval(() => undefined, 1000);
    realClock.clearInterval(i);
    const f = realClock.requestFrame(() => undefined);
    realClock.cancelFrame(f);
  });
});

describe("no persisted media URLs", () => {
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? files(full) : [full];
    });
  }
  it("does not touch web storage in the data layer", () => {
    const root = join(__dirname, "../../src/radio");
    const data = [
      ...files(join(root, "core")),
      join(root, "api.ts"),
      join(root, "media.ts"),
      join(root, "chapters.ts"),
      join(root, "timeline.ts"),
      join(root, "stores/chapters.ts"),
    ];
    for (const file of data) {
      expect(readFileSync(file, "utf-8"), file).not.toMatch(
        /(localStorage|sessionStorage)[.[]|indexedDB/,
      );
    }
  });

  it("has no non-ASCII dash in the files of the core strand", () => {
    const root = join(__dirname, "../../src/radio");
    const all = [
      ...files(join(root, "core")),
      join(root, "locales/domain.de.json"),
      join(root, "locales/domain.en.json"),
    ];
    for (const file of all) {
      expect(readFileSync(file, "utf-8"), file).not.toMatch(/[–—]/);
    }
  });
});
