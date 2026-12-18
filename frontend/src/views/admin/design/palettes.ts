import type { AdminPalette } from "@/composables/useAdminPalette";

/**
 * The 12 palettes of backend/apps/exports/palettes.toml (source design/poc/shared/themes.js).
 * The API only lists the names (`/cv/pdf/options/`) and the tokens of the current radio palette
 * (`palette` of the person), so the tokens of all palettes are kept here for the picker.
 */
export const PALETTES: Record<string, AdminPalette> = {
  Salbei: {
    accent: "#6b8f71",
    work: "#5d7f98",
    school: "#6b8f71",
    life: "#c79563",
    bg: "#f4f6f1",
    surface: "#fdfefb",
    ink: "#1f2a22",
    muted: "#627066",
  },
  Mint: {
    accent: "#3f9d88",
    work: "#4a7c9b",
    school: "#5aa38a",
    life: "#d99a6c",
    bg: "#f1f7f4",
    surface: "#ffffff",
    ink: "#16211e",
    muted: "#5f7168",
  },
  "Sand Marine": {
    accent: "#2f4a6b",
    work: "#2f4a6b",
    school: "#7f9c8a",
    life: "#c98b5b",
    bg: "#f7f3ec",
    surface: "#fffdf9",
    ink: "#25211b",
    muted: "#766d60",
  },
  Lavendel: {
    accent: "#7c6fd0",
    work: "#6d78c9",
    school: "#6bb3b0",
    life: "#e0a07e",
    bg: "#f4f3fa",
    surface: "#ffffff",
    ink: "#1c1b2a",
    muted: "#66647d",
  },
  Pfirsich: {
    accent: "#d9775a",
    work: "#5a7ea6",
    school: "#7fae96",
    life: "#c9a14a",
    bg: "#faf4f0",
    surface: "#fffefd",
    ink: "#2a2220",
    muted: "#7b6a64",
  },
  Himmel: {
    accent: "#4a90c2",
    work: "#4a90c2",
    school: "#6fb7a8",
    life: "#e2a56e",
    bg: "#f1f5f9",
    surface: "#ffffff",
    ink: "#0f1b2b",
    muted: "#5b6b7e",
  },
  "Rose Pflaume": {
    accent: "#b5677d",
    work: "#7a6a9c",
    school: "#6fa29a",
    life: "#d3956f",
    bg: "#f8f2f4",
    surface: "#fffdfd",
    ink: "#2a1f25",
    muted: "#7a6670",
  },
  "Oliv Butter": {
    accent: "#9a8a3a",
    work: "#5f7f8f",
    school: "#7f9a5f",
    life: "#d08a5a",
    bg: "#f7f5ea",
    surface: "#fffffc",
    ink: "#25241a",
    muted: "#707060",
  },
  "Schiefer Teal": {
    accent: "#2f7f86",
    work: "#3f6f8f",
    school: "#4f9a8a",
    life: "#d49a62",
    bg: "#eff4f5",
    surface: "#ffffff",
    ink: "#14272b",
    muted: "#587076",
  },
  "Koralle Navy": {
    accent: "#e0705a",
    work: "#34506e",
    school: "#5aa396",
    life: "#e0a24f",
    bg: "#f8f3f0",
    surface: "#fffefd",
    ink: "#1d2430",
    muted: "#6c6a72",
  },
  "Graphit Zitrone": {
    accent: "#3d4a57",
    work: "#3d4a57",
    school: "#7a9b8e",
    life: "#d6b04a",
    bg: "#f3f4f5",
    surface: "#ffffff",
    ink: "#171b1f",
    muted: "#66707a",
  },
  "Aqua Rosa": {
    accent: "#3fa7a3",
    work: "#8a6fa8",
    school: "#3fa7a3",
    life: "#e39a8f",
    bg: "#f0f6f6",
    surface: "#ffffff",
    ink: "#162426",
    muted: "#5a7274",
  },
};

export const DEFAULT_PALETTE = "Aqua Rosa";

/** Tokens for a palette name; unknown names fall back to the default palette. */
export function paletteTokens(name: string): AdminPalette {
  const tokens = PALETTES[name] ?? PALETTES[DEFAULT_PALETTE];
  return { name: PALETTES[name] ? name : DEFAULT_PALETTE, ...tokens };
}
