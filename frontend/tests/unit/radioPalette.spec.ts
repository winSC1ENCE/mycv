import { describe, expect, it } from "vitest";
import {
  DEFAULT_RADIO_PALETTE,
  accentInk,
  contrastRatio,
  mixHex,
  paletteBackground,
  paletteVars,
  validPalette,
} from "@/radio/core/palette";

const salbei = {
  name: "Salbei",
  accent: "#6b8f71",
  work: "#5d7f98",
  school: "#6b8f71",
  life: "#c79563",
  bg: "#f4f6f1",
  surface: "#fdfefb",
  ink: "#1f2a22",
  muted: "#627066",
};

describe("radio palette", () => {
  it("rejects missing or invalid tokens", () => {
    expect(validPalette(null)).toBeNull();
    expect(validPalette(undefined)).toBeNull();
    expect(validPalette({ ...salbei, bg: "red" })).toBeNull();
    expect(validPalette({ ...salbei, ink: undefined })).toBeNull();
    expect(validPalette(salbei)).toEqual(salbei);
  });

  it("sets all eight tokens in light mode", () => {
    expect(paletteVars(salbei, "light")).toEqual({
      "--accent": "#6b8f71",
      "--accent-ink": "#ffffff",
      "--k-work": "#5d7f98",
      "--k-school": "#6b8f71",
      "--k-life": "#c79563",
      "--bg": "#f4f6f1",
      "--surface": "#fdfefb",
      "--ink": "#1f2a22",
      "--muted": "#627066",
    });
  });

  it("sets accent, its ink and lane tones in dark mode (neutrals derive from the accent)", () => {
    expect(Object.keys(paletteVars(salbei, "dark")).sort()).toEqual([
      "--accent",
      "--accent-ink",
      "--k-life",
      "--k-school",
      "--k-work",
    ]);
    expect(paletteVars(salbei, "dark")["--accent-ink"]).toBe("#ffffff");
  });

  it("sets nothing without a valid palette", () => {
    expect(paletteVars(null, "light")).toEqual({});
    expect(paletteVars({ accent: "x" }, "dark")).toEqual({});
  });

  it("uses the palette ink on light accents", () => {
    // "Aqua Rosa" (palettes.toml): white has less than 3:1 on its light accent.
    const aquaRosa = { ...salbei, name: "Aqua Rosa", accent: "#3fa7a3", ink: "#162426" };
    expect(accentInk(aquaRosa)).toBe("#162426");
    expect(accentInk(DEFAULT_RADIO_PALETTE)).toBe("#ffffff");
    expect(accentInk(salbei)).toBe("#ffffff");
  });

  it("computes mix and contrast", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });

  it("derives the theme-color from the palette, default without data", () => {
    expect(paletteBackground(salbei, "light")).toBe("#f4f6f1");
    expect(paletteBackground(null, "light")).toBe(DEFAULT_RADIO_PALETTE.bg);
    expect(paletteBackground(salbei, "dark")).toBe(mixHex("#6b8f71", "#0c0e10", 0.07));
  });
});
