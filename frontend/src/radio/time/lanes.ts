import type { Episode, TimeAxis, TimeLane } from "../core/types";
import { TRACK_GAP } from "../core/pick";
import { TIME_LANES } from "../core/types";

/** Colour token of a lane (`--c-<token>`): the POC names are work, school, life; mile and proj are new. */
export const LANE_TOKEN: Readonly<Record<TimeLane, "work" | "school" | "life" | "proj" | "mile">> =
  {
    work: "work",
    education: "school",
    hobby: "life",
    project: "proj",
    milestone: "mile",
  };

/** Fraction [0..1] as a CSS percentage with three decimals (POC `pct`). */
export function pct(fraction: number): string {
  return `${(fraction * 100).toFixed(3)}%`;
}

/**
 * Hobby points are open rings (POC `.d.lock`, `RM.locked`: life lane without
 * key). A hobby chapter shown with a key (visibility "key") is a filled point.
 */
export function isRing(e: Pick<Episode, "lane" | "point" | "chapter">): boolean {
  return e.point && e.lane === "hobby" && e.chapter.visibility !== "key";
}

/** Style of a bar or a point of an episode on the lane box. */
export function markStyle(
  e: Pick<Episode, "lane" | "point" | "geo" | "track" | "tracks">,
): Record<string, string> {
  const row = TIME_LANES.indexOf(e.lane);
  const kc = `var(--c-${LANE_TOKEN[e.lane]})`;
  if (e.point) {
    return {
      left: pct((e.geo.a + e.geo.b) / 2),
      top: `calc(${row} * var(--rowh) + var(--rowh) / 2)`,
      "--kc": kc,
    };
  }
  // Sub-tracks share the constant row: offset (in pitches) from the row centre, pitch as in `trackPitch`.
  const slot = e.track - (e.tracks - 1) / 2;
  const pitch = `min(var(--bh) + ${TRACK_GAP}px, (var(--rowh) - var(--bh) - 2px) / ${Math.max(1, e.tracks - 1)})`;
  return {
    left: pct(e.geo.a),
    width: pct(e.geo.b - e.geo.a),
    top: `calc(${row} * var(--rowh) + (var(--rowh) - var(--bh)) / 2 + ${slot} * ${pitch})`,
    "--kc": kc,
  };
}

/** Decade labels of the axis with their left position. */
export function axisLabels(axis: TimeAxis): { year: number; left: string }[] {
  const span = axis.y1 - axis.y0;
  return axis.ticks.map((year) => ({ year, left: pct((year - axis.y0) / span) }));
}

/** Text block of a chapter description: a paragraph or a bullet list. */
export type DetailBlock = { type: "p"; text: string } | { type: "ul"; items: string[] };

const BULLET = /^\s*[-*]\s+(.*)$/;

/**
 * Split a description into paragraphs and bullet lists: lines starting with
 * `- ` or `* ` form a list, other non-empty lines are paragraphs.
 */
export function detailBlocks(text: string): DetailBlock[] {
  const blocks: DetailBlock[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const bullet = BULLET.exec(raw);
    const last = blocks[blocks.length - 1];
    if (bullet !== null) {
      const item = (bullet[1] ?? "").trim();
      if (last?.type === "ul") last.items.push(item);
      else blocks.push({ type: "ul", items: [item] });
    } else if (raw.trim() !== "") {
      blocks.push({ type: "p", text: raw.trim() });
    }
  }
  return blocks;
}
