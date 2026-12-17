import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import RadioIcon from "@/radio/components/icons/RadioIcon.vue";
import { ICONS, type IconName } from "@/radio/components/icons/iconData";
import { loadPlayer } from "@/radio/components/home/playerLoader";
import homeDe from "@/radio/locales/home.de.json";
import homeEn from "@/radio/locales/home.en.json";

const SRC = join(__dirname, "..", "..", "src", "radio");
const TESTS = __dirname;

// Built at runtime so this file itself stays free of the banned characters.
const BANNED_DASH = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
const ARROW = String.fromCharCode(0x2192);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** All files of the home strand (sources and tests). */
const OWNED: string[] = [
  join(SRC, "views", "RadioView.vue"),
  ...walk(join(SRC, "components", "home")),
  ...walk(join(SRC, "components", "icons")),
  join(SRC, "styles", "tokens.css"),
  join(SRC, "styles", "base.css"),
  join(SRC, "styles", "home.css"),
  join(SRC, "home", "useTuneSweep.ts"),
  join(SRC, "composables", "useScrollLock.ts"),
  join(SRC, "composables", "useRefreshGuard.ts"),
  join(SRC, "locales", "home.de.json"),
  join(SRC, "locales", "home.en.json"),
  ...readdirSync(TESTS)
    .filter((f) => f.startsWith("radioHome"))
    .map((f) => join(TESTS, f)),
  join(TESTS, "..", "e2e", "radio-home.spec.ts"),
];

function flatten(node: unknown, prefix = ""): string[] {
  if (typeof node === "string") return [prefix];
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

describe("home locale", () => {
  it("DE and EN have the same keys and no empty text", () => {
    const de = flatten(homeDe).sort();
    const en = flatten(homeEn).sort();
    expect(de).toEqual(en);
    expect(de.length).toBeGreaterThan(30);
    const values = (node: unknown): string[] =>
      typeof node === "string"
        ? [node]
        : Object.values(node as Record<string, unknown>).flatMap(values);
    for (const v of [...values(homeDe), ...values(homeEn)]) expect(v.trim()).not.toBe("");
  });

  it("every key used in the home components exists in both languages", () => {
    const keys = new Set(flatten(homeDe.radiohome));
    const used = new Set<string>();
    for (const file of OWNED.filter((f) => /\.(vue|ts)$/.test(f) && !f.includes("radioHome"))) {
      const text = readFileSync(file, "utf-8");
      for (const m of text.matchAll(/radiohome\.([A-Za-z.]+?)(?=["'`$)\s,}])/g)) {
        used.add(`radiohome.${m[1]}`);
      }
    }
    expect(used.size).toBeGreaterThan(20);
    for (const key of used) {
      const wanted = key.replace(/\.$/, "");
      const hit = [...keys].some(
        (k) => `radiohome.${k}` === wanted || `radiohome.${k}`.startsWith(`${wanted}.`),
      );
      expect(hit, `missing key ${wanted}`).toBe(true);
    }
  });
});

describe("home files", () => {
  it("contain only ASCII hyphens (no en or em dash, no U+2192)", () => {
    for (const file of OWNED) {
      const text = readFileSync(file, "utf-8");
      expect(BANNED_DASH.test(text), relative(SRC, file)).toBe(false);
    }
    // The arrow of the hero subtitle is an SVG, not the glyph.
    for (const file of OWNED.filter((f) => f.endsWith(".vue") || f.endsWith(".json"))) {
      expect(readFileSync(file, "utf-8").includes(ARROW), relative(SRC, file)).toBe(false);
    }
  });

  it("use no v-html and no element outside the .radio-root scope in the CSS", () => {
    for (const file of OWNED.filter((f) => f.endsWith(".vue"))) {
      expect(readFileSync(file, "utf-8").includes("v-html"), relative(SRC, file)).toBe(false);
    }
    for (const name of ["tokens.css", "base.css", "home.css"]) {
      const css = readFileSync(join(SRC, "styles", name), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
      // Every selector of a rule starts with .radio-root, :where(.radio-root) or html.radio-lock;
      // at-rule blocks (media, keyframes) are checked one level down.
      const selectors = [...css.matchAll(/(^|[}{])\s*([^@{}]+?)\s*\{/g)].map((m) => m[2] ?? "");
      for (const group of selectors) {
        for (const sel of group.split(",").map((s) => s.trim())) {
          if (/^(from|to|\d+%|50%)$/.test(sel)) continue;
          expect(sel, `${name}: ${sel}`).toMatch(
            /^(\.radio-root|:where\(\.radio-root\)|html\.radio-lock)/,
          );
        }
      }
    }
  });
});

describe("icons", () => {
  it("every icon renders an svg with its elements", () => {
    for (const name of Object.keys(ICONS) as IconName[]) {
      const wrapper = mount(RadioIcon, { props: { name } });
      const svg = wrapper.get("svg");
      expect(svg.attributes("aria-hidden")).toBe("true");
      expect(svg.element.children.length, name).toBe(ICONS[name].els.length);
      expect(svg.attributes("fill"), name).toBe(ICONS[name].filled ? "currentColor" : "none");
    }
  });
});

describe("player loader", () => {
  it("is a lazy loader or null until the player strand delivers PlayerOverlay.vue", () => {
    expect(loadPlayer === null || typeof loadPlayer === "function").toBe(true);
  });
});
