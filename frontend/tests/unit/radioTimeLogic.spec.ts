import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLL_MS } from "@/radio/core/machine";
import { rollSteps } from "@/radio/core/roll";
import { WARP_HOLD_MS, WARP_STEP_MS } from "@/radio/core/warp";
import { LANE_TOKEN, axisLabels, detailBlocks, markStyle, isRing, pct } from "@/radio/time/lanes";
import { pickTiles } from "@/radio/time/tiles";
import type { ChapterMedia } from "@/radio/types";
import { MEDIA_EXTRA } from "./helpers-media";
import timeDe from "@/radio/locales/time.de.json";
import timeEn from "@/radio/locales/time.en.json";
import mediaDe from "@/radio/locales/media.de.json";
import mediaEn from "@/radio/locales/media.en.json";

const geo = { a: 0.1, b: 0.3 };

function keys(node: unknown, prefix = ""): string[] {
  if (typeof node !== "object" || node === null) return [prefix];
  return Object.entries(node).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("lane geometry", () => {
  it("formats fractions as percentages with three decimals", () => {
    expect(pct(0.5)).toBe("50.000%");
    expect(pct(1 / 3)).toBe("33.333%");
  });

  it("places a bar on its row, a point on the middle of the row", () => {
    const bar = markStyle({ lane: "education", point: false, geo, track: 0, tracks: 1 });
    expect(bar.left).toBe("10.000%");
    expect(bar.width).toBe("20.000%");
    expect(bar.top).toBe(
      "calc(1 * var(--rowh) + (var(--rowh) - var(--bh)) / 2 + 0 * min(var(--bh) + 1.5px, (var(--rowh) - var(--bh) - 2px) / 1))",
    );
    expect(bar["--kc"]).toBe("var(--c-school)");
    const point = markStyle({ lane: "hobby", point: true, geo, track: 0, tracks: 1 });
    expect(point.left).toBe("20.000%");
    expect(point.width).toBeUndefined();
    expect(point.top).toBe("calc(2 * var(--rowh) + var(--rowh) / 2)");
  });

  it("offsets sub-tracks around the row centre inside the constant row", () => {
    const a = markStyle({ lane: "work", point: false, geo, track: 0, tracks: 2 });
    const b = markStyle({ lane: "work", point: false, geo, track: 1, tracks: 2 });
    expect(a.top).toContain("+ -0.5 * min(");
    expect(b.top).toContain("+ 0.5 * min(");
    expect(a.top).toContain("/ 1))");
  });

  it("puts projects on the fourth and milestones on the fifth row with own colours", () => {
    const proj = markStyle({ lane: "project", point: true, geo, track: 0, tracks: 1 });
    expect(proj.top).toBe("calc(3 * var(--rowh) + var(--rowh) / 2)");
    expect(proj["--kc"]).toBe("var(--c-proj)");
    const mile = markStyle({ lane: "milestone", point: true, geo, track: 0, tracks: 1 });
    expect(mile.width).toBeUndefined();
    expect(mile.top).toBe("calc(4 * var(--rowh) + var(--rowh) / 2)");
    expect(mile["--kc"]).toBe("var(--c-mile)");
  });

  it("draws hobby points as rings unless the chapter needs a key", () => {
    const chapter = (visibility: "public" | "key"): never => ({ visibility }) as never;
    expect(isRing({ lane: "hobby", point: true, chapter: chapter("public") })).toBe(true);
    expect(isRing({ lane: "hobby", point: true, chapter: chapter("key") })).toBe(false);
    expect(isRing({ lane: "work", point: true, chapter: chapter("public") })).toBe(false);
    expect(isRing({ lane: "hobby", point: false, chapter: chapter("public") })).toBe(false);
  });

  it("maps lanes onto the colour tokens of the POC", () => {
    expect(LANE_TOKEN).toEqual({
      work: "work",
      education: "school",
      hobby: "life",
      project: "proj",
      milestone: "mile",
    });
  });

  it("labels the decades from the axis", () => {
    expect(axisLabels({ y0: 1980, y1: 2030, ticks: [1990, 2000] })).toEqual([
      { year: 1990, left: "20.000%" },
      { year: 2000, left: "40.000%" },
    ]);
  });
});

describe("detail blocks", () => {
  it("splits paragraphs and bullet lists, no markup", () => {
    expect(detailBlocks("Intro\n- one\n* two\n\nOutro <b>x</b>")).toEqual([
      { type: "p", text: "Intro" },
      { type: "ul", items: ["one", "two"] },
      { type: "p", text: "Outro <b>x</b>" },
    ]);
    expect(detailBlocks("")).toEqual([]);
  });
});

describe("media tiles", () => {
  const item = (
    id: number,
    role: ChapterMedia["role"],
    kind: ChapterMedia["kind"],
    url: string | null = `/m/${id}`,
  ): ChapterMedia => ({ id, role, kind, url, alt_text: "", ...MEDIA_EXTRA });

  it("takes the cover, then the first document, else the first gallery item", () => {
    const media = [
      item(1, "gallery", "image"),
      item(2, "cover", "image"),
      item(3, "attachment", "document"),
    ];
    expect(pickTiles(media, true)).toEqual({ first: media[1], second: media[2] });
    expect(pickTiles(media.slice(0, 2), true)).toEqual({ first: media[1], second: media[0] });
    expect(pickTiles([], true)).toEqual({ first: null, second: null });
  });

  it("shows only the cover without key", () => {
    const media = [item(1, "cover", "image"), item(2, "attachment", "document")];
    expect(pickTiles(media, false)).toEqual({ first: media[0], second: null });
  });

  it("uses a certificate as tile 2 when there is no document", () => {
    const media = [item(1, "cover", "image"), item(2, "gallery", "image")];
    const cert = {
      id: 7,
      name: "Certificate",
      name_de: "Zertifikat",
      issuer: "Issuer",
      issue_date: "2024-01-01",
      url: "/media/c.pdf?sig=x",
      preview_url: null,
      has_file: true,
    };
    const doc = {
      id: -7,
      role: "attachment",
      kind: "document",
      url: cert.url,
      ...MEDIA_EXTRA,
    };
    expect(pickTiles(media, true, [cert], "de").second).toEqual({ ...doc, alt_text: "Zertifikat" });
    expect(pickTiles(media, true, [cert], "en").second).toEqual({
      ...doc,
      alt_text: "Certificate",
    });
    expect(pickTiles(media, true, [{ ...cert, url: null }]).second).toEqual(media[1]);
    // without key: a certificate with a signed URL never shows; the public gallery does (#140)
    expect(pickTiles(media, false, [cert]).second).toEqual(media[1]);
    expect(pickTiles([media[0]!], false, [cert]).second).toBeNull();
    const withDoc = [...media, item(3, "attachment", "document")];
    expect(pickTiles(withDoc, true, [cert]).second).toEqual(withDoc[2]);
  });

  it("shows key-only photos blurred without key, never with an unsafe placeholder (#147)", () => {
    const blur = "data:image/webp;base64,UklGRg==";
    const locked = (id: number, role: ChapterMedia["role"], b: string | null = blur) => ({
      ...item(id, role, "image", null),
      requires_key: true,
      blur: b,
    });
    const cover = locked(1, "cover");
    const gallery = locked(2, "gallery");
    expect(pickTiles([cover, gallery], false)).toEqual({ first: cover, second: gallery });
    // a public gallery photo wins over a blurred one; a real cover wins too
    const open = item(3, "gallery", "image");
    const realCover = item(4, "cover", "image");
    expect(pickTiles([gallery, open, realCover], false)).toEqual({
      first: realCover,
      second: open,
    });
    // a locked document still comes first in tile 2
    const doc = item(5, "attachment", "document", null);
    expect(pickTiles([gallery, doc], false).second?.id).toBe(5);
    // unsafe or missing placeholders are never used
    for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "https://x.example/b.webp", null]) {
      expect(pickTiles([locked(1, "cover", bad), locked(2, "gallery", bad)], false)).toEqual({
        first: null,
        second: null,
      });
    }
  });

  it("drops items without a safe URL", () => {
    const media = [
      item(1, "cover", "image", null),
      item(2, "gallery", "image", "javascript:alert(1)"),
      item(3, "gallery", "image", "//evil.example/x.png"),
    ];
    expect(pickTiles(media, true)).toEqual({ first: null, second: null });
  });
});

describe("flip clock and warp rules of the POC", () => {
  it("rolls in at most 7 steps within 380 ms", () => {
    expect(ROLL_MS).toBe(380);
    const steps = rollSteps(1984, 2023, ROLL_MS, false);
    expect(steps).toHaveLength(7);
    expect(steps[steps.length - 1]).toEqual({ value: 2023, at: 380 });
    expect(steps.map((s) => s.at)).toEqual([...steps.map((s) => s.at)].sort((a, b) => a - b));
    expect(rollSteps(1984, 1986, ROLL_MS, false)).toHaveLength(2);
    expect(rollSteps(1984, 2023, ROLL_MS, true)).toEqual([{ value: 2023, at: 0 }]);
  });

  it("holds 420 ms before the warp and steps one year per 60 ms", () => {
    expect(WARP_HOLD_MS).toBe(420);
    expect(WARP_STEP_MS).toBe(60);
  });
});

describe("time travel files", () => {
  const css = readFileSync(resolve(__dirname, "../../src/radio/styles/time.css"), "utf-8");

  it("flip animation .22 s ease-out, off for reduced motion", () => {
    expect(css).toMatch(/\.dg\.flip \{\s*animation: radio-flip 0\.22s ease-out;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none/);
  });

  it("sizes the lanes box: 5 rows of 3/4 POC pitch plus 22 px plus 4 px padding", () => {
    expect(css).toMatch(/height: calc\(var\(--rowh\) \* 5 \+ 22px \+ 4px\)/);
    // Row 24 px (mobile) and 28.5 px (desktop) = 3/4 of the POC row; the project lane (#138)
    // adds one row. Small screens: 5 * 19.2 = 4 * 24, the box keeps the four-lane height.
    expect(css).toMatch(/--rowh: 24px/);
    expect(css).toMatch(/--rowh: 28\.5px/);
    expect(css).toMatch(/--rowh: 19\.2px/);
  });

  it("draws the bars as thin capsules, the active one thicker and opaque", () => {
    expect(css).toMatch(/--bh: 5px/);
    expect(css).toMatch(/\.pl \.bar\.cur \{[^}]*transform: scaleY\(1\.8\)[^}]*opacity: 1/);
  });

  it("has the same keys in German and English and only ASCII hyphens", () => {
    expect(keys(timeDe).sort()).toEqual(keys(timeEn).sort());
    expect(keys(mediaDe).sort()).toEqual(keys(mediaEn).sort());
    const files = [
      "src/radio/styles/time.css",
      "src/radio/player/modes/TimeMode.vue",
      "src/radio/locales/time.de.json",
      "src/radio/locales/time.en.json",
      "src/radio/locales/media.de.json",
      "src/radio/locales/media.en.json",
      "src/radio/time/lanes.ts",
      "src/radio/time/tiles.ts",
      "src/radio/time/store.ts",
      "src/radio/time/chrome.ts",
      "src/radio/time/TimeChrome.vue",
      "src/radio/time/TimeFlip.vue",
      "src/radio/time/TimeLanes.vue",
      "src/radio/time/TimeStage.vue",
      "src/radio/time/TimeTile.vue",
    ];
    for (const f of files) {
      const text = readFileSync(resolve(__dirname, "../..", f), "utf-8");
      expect(/[–—→]/.test(text), f).toBe(false);
    }
  });
});
