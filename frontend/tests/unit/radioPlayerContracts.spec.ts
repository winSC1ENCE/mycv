import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import de from "@/radio/locales/player.de.json";
import en from "@/radio/locales/player.en.json";
import { LazyPlayerOverlay, preloadPlayer } from "@/radio/player/useLazyPlayer";

function keys(node: unknown, prefix = ""): string[] {
  if (typeof node !== "object" || node === null) return [prefix];
  return Object.entries(node).flatMap(([k, v]) => keys(v, prefix === "" ? k : `${prefix}.${k}`));
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("player texts", () => {
  it("German and English have the same keys, none empty", () => {
    expect(keys(de.radioplayer).sort()).toEqual(keys(en.radioplayer).sort());
    const empty = (o: unknown): boolean =>
      typeof o === "string" ? o === "" : Object.values(o as object).some(empty);
    expect(empty(de.radioplayer)).toBe(false);
    expect(empty(en.radioplayer)).toBe(false);
  });
});

describe("player files", () => {
  it("contain no en dash and no em dash", () => {
    const root = resolve(__dirname, "../../src/radio");
    const mine = [
      ...files(join(root, "player")),
      join(root, "stores/player.ts"),
      join(root, "styles/player.css"),
      join(root, "locales/player.de.json"),
      join(root, "locales/player.en.json"),
    ];
    for (const file of mine) {
      expect(readFileSync(file, "utf-8"), file).not.toMatch(/[–—]/);
    }
  });
});

describe("lazy player", () => {
  it("loads the overlay through a dynamic import", async () => {
    expect(LazyPlayerOverlay).toBeDefined();
    await expect(preloadPlayer()).resolves.toHaveProperty("default");
  });
});
