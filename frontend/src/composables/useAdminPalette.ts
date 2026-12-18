import { ref } from "vue";
import { contrastRatio, mixHex } from "@/radio/core/palette";

/** Palette tokens as delivered by the API (name plus the eight colours). */
export interface AdminPalette {
  name?: string;
  accent: string;
  work: string;
  school: string;
  life: string;
  bg: string;
  surface: string;
  ink: string;
  muted: string;
}

const LANE_KEYS = ["accent", "work", "school", "life"] as const;
const SURFACE_KEYS = ["bg", "surface", "ink", "muted"] as const;

const HEX = /^#[0-9a-f]{6}$/i;
const DARK_INK = "#14201f";
/** WCAG AA for normal text. */
const MIN_TEXT_CONTRAST = 4.5;

/** Text colour on the accent with at least 4.5:1 (white or a near-black). */
export function adminAccentInk(accent: string): string {
  return contrastRatio("#ffffff", accent) >= contrastRatio(DARK_INK, accent) ? "#ffffff" : DARK_INK;
}

/** The muted colour, darkened toward the ink until it reads 4.5:1 on the neutral chip tint. */
export function adminMuted(palette: AdminPalette): string {
  if (![palette.muted, palette.ink, palette.surface].every((c) => HEX.test(c)))
    return palette.muted;
  // `.badge.muted` sits on --line (11 % ink over the surface).
  const chip = mixHex(palette.ink, palette.surface, 0.11);
  let muted = palette.muted;
  for (
    let share = 0.1;
    contrastRatio(muted, chip) < MIN_TEXT_CONTRAST && share <= 1;
    share += 0.1
  ) {
    muted = mixHex(palette.ink, palette.muted, share);
  }
  return muted;
}

/**
 * Apply a palette to the admin root by setting its CSS variables. In dark mode bg, surface,
 * ink and muted are derived from the accent by admin-tokens.css, so only the accent and lane
 * colours are set then. `null` removes everything (back to the default palette).
 */
export function applyAdminPalette(
  el: HTMLElement,
  palette: AdminPalette | null,
  dark: boolean,
): void {
  for (const key of [...LANE_KEYS, ...SURFACE_KEYS]) el.style.removeProperty(`--${key}`);
  el.style.removeProperty("--accent-ink");
  if (!palette) return;
  for (const key of LANE_KEYS) el.style.setProperty(`--${key}`, palette[key]);
  if (HEX.test(palette.accent))
    el.style.setProperty("--accent-ink", adminAccentInk(palette.accent));
  if (!dark) for (const key of SURFACE_KEYS) el.style.setProperty(`--${key}`, palette[key]);
  if (!dark) el.style.setProperty("--muted", adminMuted(palette));
}

const palette = ref<AdminPalette | null>(null);

/** Shared palette state: the shell applies it, pages (e.g. Design) may set it for a live preview. */
export function useAdminPalette() {
  function setPalette(next: AdminPalette | null): void {
    palette.value = next;
  }
  return { palette, setPalette };
}
