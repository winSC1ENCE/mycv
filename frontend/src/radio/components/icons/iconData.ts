/**
 * Icon set of the radio (design/poc/shared/rm.js `IC`, show.js `LOGO`, `ICF`, `ICP`),
 * 24 x 24 view box. Stroke icons use `currentColor` with the given stroke width,
 * filled icons only fill. No markup strings: the component renders the elements.
 */

export type IconElement =
  | { tag: "path"; d: string }
  | { tag: "circle"; cx: number; cy: number; r: number; fill?: string }
  | { tag: "rect"; x: number; y: number; width: number; height: number; rx: number };

export interface IconDef {
  /** True for solid icons (fill only, no stroke). */
  filled: boolean;
  /** Stroke width of stroke icons. */
  sw: number;
  els: readonly IconElement[];
}

const stroke = (els: readonly IconElement[], sw = 2): IconDef => ({ filled: false, sw, els });
const solid = (d: string): IconDef => ({ filled: true, sw: 0, els: [{ tag: "path", d }] });
const path = (d: string): IconElement => ({ tag: "path", d });

export const ICONS = {
  logo: stroke(
    [
      path(
        "M4.5 9.5a10 10 0 0 1 0 5M19.5 9.5a10 10 0 0 0 0 5M8 7.5a6 6 0 0 0 0 9M16 7.5a6 6 0 0 1 0 9",
      ),
      { tag: "circle", cx: 12, cy: 12, r: 1.8, fill: "currentColor" },
    ],
    2.2,
  ),
  lock: stroke([
    { tag: "rect", x: 5, y: 11, width: 14, height: 9, rx: 2 },
    path("M8 11V8a4 4 0 0 1 8 0v3"),
  ]),
  key: stroke([{ tag: "circle", cx: 8, cy: 15, r: 4 }, path("M10.8 12.2 20 3M16 7l3 3M14 9l2 2")]),
  sun: stroke([
    { tag: "circle", cx: 12, cy: 12, r: 4 },
    path(
      "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
    ),
  ]),
  moon: stroke([path("M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z")]),
  spk: stroke([path("M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13")]),
  spkoff: stroke([path("M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6")]),
  x: stroke([path("M6 6l12 12M18 6 6 18")]),
  more: stroke([path("M4 7h16M4 12h16M4 17h16")]),
  back: stroke([path("m15 18-6-6 6-6")]),
  down: stroke([path("m6 9 6 6 6-6")]),
  up: stroke([path("m6 15 6-6 6 6")]),
  arrow: stroke([path("M4 12h16M14 6l6 6-6 6")], 2.4),
  next: solid("M5 5v14l9-7zM15 5h3v14h-3z"),
  prev: solid("M19 5v14l-9-7zM6 5h3v14H6z"),
  play: solid("M7 4v16l13-8z"),
  pause: solid("M6 4h4v16H6zM14 4h4v16h-4z"),
  clock: stroke([{ tag: "circle", cx: 12, cy: 12, r: 9 }, path("M12 7v5l3 2")]),
  radio: stroke([
    { tag: "rect", x: 3, y: 8, width: 18, height: 12, rx: 2 },
    path("M7 8 17 3M8 14h.01M12 14h5"),
  ]),
  file: stroke(
    [
      path("M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"),
      path("M14 3v5h5M9 13h6M9 17h4"),
    ],
    1.8,
  ),
  photo: stroke(
    [
      { tag: "rect", x: 3, y: 5, width: 18, height: 14, rx: 2 },
      { tag: "circle", cx: 9, cy: 11, r: 2 },
      path("m21 16-5-5-8 8"),
    ],
    1.8,
  ),
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;
