import { ref } from "vue";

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
  if (!palette) return;
  for (const key of LANE_KEYS) el.style.setProperty(`--${key}`, palette[key]);
  if (!dark) for (const key of SURFACE_KEYS) el.style.setProperty(`--${key}`, palette[key]);
}

const palette = ref<AdminPalette | null>(null);

/** Shared palette state: the shell applies it, pages (e.g. Design) may set it for a live preview. */
export function useAdminPalette() {
  function setPalette(next: AdminPalette | null): void {
    palette.value = next;
  }
  return { palette, setPalette };
}
