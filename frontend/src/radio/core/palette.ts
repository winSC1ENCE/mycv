/**
 * Runtime palette of the radio (#48). Pure functions, no Vue.
 *
 * The API delivers eight tokens (`accent`, `work`, `school`, `life`, `bg`, `surface`, `ink`,
 * `muted`, from `Person.radio_palette`, see `apps/exports/palettes.toml`). They are applied as
 * CSS custom properties on `.radio-root`; everything else (`--accent-soft`, `--line`,
 * `--accent-text`, `--accent-lang`, `--shadow`, `--c-*`, ...) is derived from them by
 * `styles/tokens.css` with `color-mix`, so it follows the palette without extra code.
 *
 * Mapping: `accent` -> `--accent`, `work` -> `--k-work`, `school` -> `--k-school`,
 * `life` -> `--k-life`, `bg` -> `--bg`, `surface` -> `--surface`, `ink` -> `--ink`,
 * `muted` -> `--muted`. `--k-mile` and `--k-proj` have no palette token and stay static.
 *
 * Light mode sets all eight. Dark mode rule (documented here and in docs/architecture.md): the
 * dark neutrals are derived from the accent, exactly as `tokens.css` does for the default
 * palette: `bg = accent 7 % over #0c0e10`, `surface = accent 9 % over #161a1d`, the lane tones
 * are the palette tones lightened by 30 % towards white, ink and muted are fixed light greys.
 * So in dark mode only `--accent`, `--k-work`, `--k-school` and `--k-life` are set; `bg`,
 * `surface`, `ink` and `muted` of the palette (light tones) are not used.
 *
 * `--accent-ink` (text on the accent) is white, unless white has a contrast below 3:1 against
 * the accent (WCAG 2.1 SC 1.4.11 / large text); then the palette `ink` is used.
 *
 * Without palette (loading, API without `palette`, invalid tokens) nothing is set and the static
 * tokens of `tokens.css` apply; they equal the default palette "Aqua Rosa".
 *
 * References:
 *   W3C, WCAG 2.1, relative luminance and contrast ratio (SC 1.4.3 definitions).
 */
import type { components } from "@/api/generated";

export type RadioPalette = components["schemas"]["RadioPalette"];
export type RadioPaletteTheme = "light" | "dark";

/** Default palette "Aqua Rosa" (`apps/exports/palettes.toml`); equals the static `tokens.css`. */
export const DEFAULT_RADIO_PALETTE: RadioPalette = {
  name: "Aqua Rosa",
  accent: "#3fa7a3",
  work: "#8a6fa8",
  school: "#3fa7a3",
  life: "#e39a8f",
  bg: "#f0f6f6",
  surface: "#ffffff",
  ink: "#162426",
  muted: "#5a7274",
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const TOKEN_KEYS = ["accent", "work", "school", "life", "bg", "surface", "ink", "muted"] as const;
const DARK_BG_BASE = "#0c0e10";
/** Minimum contrast of white text on the accent before the palette ink is used instead. */
const ACCENT_INK_MIN_CONTRAST = 3;

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** `color-mix(in srgb, a share%, b)` for two `#rrggbb` colours. */
export function mixHex(a: string, b: string, share: number): string {
  const [ca, cb] = [channels(a), channels(b)];
  return `#${ca
    .map((v, i) =>
      Math.round(v * share + (cb[i] as number) * (1 - share))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function luminance(hex: string): number {
  const lin = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** WCAG contrast ratio of two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The palette when all eight tokens are valid `#rrggbb` colours, else `null`. */
export function validPalette(
  palette: Partial<RadioPalette> | null | undefined,
): RadioPalette | null {
  if (palette === null || palette === undefined) return null;
  for (const key of TOKEN_KEYS) {
    const value = palette[key];
    if (typeof value !== "string" || !HEX.test(value)) return null;
  }
  return { ...(palette as RadioPalette) };
}

/** Text colour on the accent: white, or the palette ink when white would be below 3:1. */
export function accentInk(palette: RadioPalette): string {
  return contrastRatio("#ffffff", palette.accent) >= ACCENT_INK_MIN_CONTRAST
    ? "#ffffff"
    : palette.ink;
}

/** CSS custom properties for `.radio-root`; empty without a valid palette. */
export function paletteVars(
  palette: Partial<RadioPalette> | null | undefined,
  theme: RadioPaletteTheme,
): Record<string, string> {
  const p = validPalette(palette);
  if (p === null) return {};
  const lanes = { "--k-work": p.work, "--k-school": p.school, "--k-life": p.life };
  // The accent (and the text on it) is the same in both themes; the surfaces are derived in dark.
  const accent = { "--accent": p.accent, "--accent-ink": accentInk(p) };
  if (theme === "dark") return { ...accent, ...lanes };
  return {
    ...accent,
    ...lanes,
    "--bg": p.bg,
    "--surface": p.surface,
    "--ink": p.ink,
    "--muted": p.muted,
  };
}

/** Page background (`theme-color` meta) of the palette; the default palette without data. */
export function paletteBackground(
  palette: Partial<RadioPalette> | null | undefined,
  theme: RadioPaletteTheme,
): string {
  const p = validPalette(palette) ?? DEFAULT_RADIO_PALETTE;
  return theme === "dark" ? mixHex(p.accent, DARK_BG_BASE, 0.07) : p.bg;
}
