import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";
import { measure, pageScrollState } from "./helpers/geometry";
import { clickTool, openTools } from "./helpers/home-tools";
import { pocCvBody } from "./helpers/poc-data";
import { preparePage, type Scenario } from "./helpers/radio-steps";
import { TID, presetId } from "../../src/radio/testids";

// Home of the new radio (strand "home"): geometry against the measured POC values, layout
// stability (0 px), needle sweep, RDS, scroll lock, a11y and visual parity with the POC
// baselines in ./__poc__. Real scrollbars are shown (a classic scrollbar would shift widths).
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const here = dirname(fileURLToPath(import.meta.url));
const geometry = JSON.parse(
  readFileSync(resolve(here, "__poc__/geometry.json"), "utf-8"),
) as Record<string, { radio: number[]; hero: number[]; pc: number[] }>;

const scenario = (
  width: number,
  height: number,
  theme: "light" | "dark",
  lang: "de" | "en" = "de",
  extra: Partial<Scenario> = {},
): Scenario => ({
  name: `${width}x${height} ${theme}`,
  width,
  height,
  theme,
  lang,
  withKey: true,
  reducedMotion: false,
  ...extra,
});

const ROOT = `[data-testid="${TID.root}"]`;
/** Boxes that must never move (home frame). */
const FIXED = [
  `${ROOT} .top`,
  `${ROOT} .radio`,
  `${ROOT} .heroes`,
  `${ROOT} .hero.a`,
  `${ROOT} .hero.b`,
  `${ROOT} .lbl`,
  `${ROOT} .presets`,
  `${ROOT} .pc`,
  `${ROOT} .tags`,
  `${ROOT} .freq small`,
  `${ROOT} .sig`,
  `${ROOT} .dial8`,
  `${ROOT} .rds`,
];

async function waitReady(page: Page): Promise<void> {
  await expect(page.getByTestId(TID.root)).toBeVisible();
  await expect(page.getByTestId(TID.start)).not.toHaveAttribute("aria-disabled", "true");
}

/**
 * Unrounded boxes in frame coordinates: on low screens `.app` scrolls inside (the user
 * scrolls, or a click scrolls the target into view); the scroll offset is added back.
 */
async function frame(page: Page, selectors: string[]): Promise<Record<string, number[] | null>> {
  return page.evaluate((sels) => {
    const top = document.querySelector(".app")?.scrollTop ?? 0;
    const out: Record<string, number[] | null> = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) {
        out[s] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      out[s] = [r.x, r.y + top, r.width, r.height];
    }
    return out;
  }, selectors);
}

const box = (value: number[] | null | undefined): number[] | null =>
  value ? value.map((n) => Math.round(n * 1000) / 1000) : null;

// ---------- geometry = POC measurements, no tolerance ----------
for (const [prefix, width, height] of [
  ["mob", 390, 844],
  ["desk", 1280, 800],
] as const) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`home geometry ${prefix} ${theme}`, () => {
      test.use({ viewport: { width, height } });

      test("radio, hero and preset boxes equal the POC", async ({ page }) => {
        await preparePage(page, scenario(width, height, theme));
        await waitReady(page);
        const poc = geometry[`${prefix}-${theme}`] as {
          radio: number[];
          hero: number[];
          pc: number[];
        };
        const got = await measure(page, [`${ROOT} .radio`, `${ROOT} .hero`, `${ROOT} .pc`]);
        expect(box(got[`${ROOT} .radio`])).toEqual(box(poc.radio));
        expect(box(got[`${ROOT} .hero`])).toEqual(box(poc.hero));
        expect(got[`${ROOT} .pc`]?.[3]).toBeCloseTo(poc.pc[3] ?? 0, 2);
      });

      test("page does not scroll, no scrollbar width", async ({ page }) => {
        await preparePage(page, scenario(width, height, theme));
        await waitReady(page);
        const state = await pageScrollState(page);
        expect(state.docOverflow).toBe(0);
        expect(state.scrollbarWidth).toBe(0);
      });
    });
  }
}

// ---------- visual parity with the POC baselines (max 1 percent) ----------
for (const [file, width, height, theme, lang] of [
  ["mob-light-01-home.png", 390, 844, "light", "de"],
  ["mob-dark-01-home.png", 390, 844, "dark", "de"],
  ["desk-light-01-home.png", 1280, 800, "light", "de"],
  ["desk-dark-01-home.png", 1280, 800, "dark", "de"],
  ["desk-light-08-home-en.png", 1280, 800, "light", "en"],
  ["bp-899-home.png", 899, 800, "light", "de"],
  ["bp-900-home.png", 900, 800, "light", "de"],
] as const) {
  test(`home matches the POC baseline ${file}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await preparePage(page, scenario(width, height, theme, lang));
    await waitReady(page);
    await page.waitForTimeout(300);
    await expect(page).toHaveScreenshot(file, { maxDiffPixelRatio: 0.01 });
  });
}

// ---------- layout stability ----------
const VIEWPORTS: readonly [number, number][] = [
  [390, 844],
  [390, 600],
  [768, 1024],
  [1280, 800],
  [1280, 600],
  [1920, 1080],
];

for (const [width, height] of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`home stability ${width}x${height} ${theme}`, () => {
      test.use({ viewport: { width, height } });

      test("language, theme, sound, key dialog and preset move nothing", async ({ page }) => {
        await preparePage(page, scenario(width, height, theme));
        await waitReady(page);
        // Needle and station text are the only things that may change; boxes stay.
        const before = await frame(page, FIXED);
        const steps: [string, () => Promise<void>][] = [
          ["language", () => clickTool(page, TID.lang)],
          ["language back", () => clickTool(page, TID.lang)],
          ["theme", () => clickTool(page, TID.theme)],
          ["theme back", () => clickTool(page, TID.theme)],
          ["sound", () => clickTool(page, TID.sound)],
          ["sound back", () => clickTool(page, TID.sound)],
          [
            "key dialog",
            async () => {
              await openTools(page);
              await page.getByTestId(TID.keyOpen).focus();
              await page.getByTestId(TID.keyOpen).press("Enter");
              await expect(page.getByTestId(TID.keyDialog)).toBeVisible();
              await page.locator("#radio-key-input").fill("wrong");
              await page.keyboard.press("Enter");
              await expect(page.locator("#radio-key-error")).not.toBeEmpty();
              await page.keyboard.press("Escape");
              await expect(page.getByTestId(TID.keyDialog)).toBeHidden();
            },
          ],
          [
            "preset",
            async () => {
              await page.getByTestId(presetId("edu")).click();
              await expect(page.locator(`${ROOT} .sname`)).toHaveText(/Bildung/);
            },
          ],
        ];
        for (const [name, run] of steps) {
          await run();
          const scroll = await pageScrollState(page);
          expect(scroll.docOverflow, `${name}: document scrolls`).toBe(0);
          expect(scroll.scrollbarWidth, `${name}: scrollbar width`).toBe(0);
          // As in the POC, "MHz" follows the value: it moves one digit for 100,0 and above.
          const sel = name === "preset" ? FIXED.filter((x) => !x.endsWith(".freq small")) : FIXED;
          const want = Object.fromEntries(Object.entries(before).filter(([k]) => sel.includes(k)));
          expect(await frame(page, sel), `${name}: boxes moved`).toEqual(want);
        }
      });
    });
  }
}

test.describe("home stability with notice, skeleton and unlock", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("skeleton to data and the key notice toast move nothing", async ({ page }) => {
    // Slow API: the skeleton is visible first.
    await page.route(
      (url) => url.pathname === "/api/cv/",
      async (route) => {
        await new Promise((r) => setTimeout(r, 700));
        await route.fulfill({ json: pocCvBody(false) });
      },
    );
    await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
    await page.goto("/?key=invalid-key");
    await expect(page.getByTestId(TID.root)).toBeVisible();
    await expect(page.getByTestId(TID.start)).toHaveAttribute("aria-disabled", "true");
    const during = await frame(page, FIXED);
    await expect(page.getByTestId(TID.start)).not.toHaveAttribute("aria-disabled", "true");
    expect(await frame(page, FIXED), "skeleton -> data").toEqual(during);
    // Invalid key link: the notice is a toast outside the flow.
    const notice = page.getByTestId(TID.keyNotice);
    await expect(notice).toBeVisible();
    expect(await frame(page, FIXED), "toast visible").toEqual(during);
    await page.getByTestId(TID.keyNoticeClose).click();
    await expect(notice).toBeHidden();
    expect(await frame(page, FIXED), "toast closed").toEqual(during);
  });

  test("the key notice can be closed while the player is open", async ({ page }) => {
    await page.route(
      (url) => url.pathname === "/api/cv/",
      (route) => route.fulfill({ json: pocCvBody(false) }),
    );
    await page.goto("/?key=invalid-key");
    const notice = page.getByTestId(TID.keyNotice);
    await expect(notice).toBeVisible();
    await page.getByTestId(TID.heroTimeline).click();
    await expect(page.getByTestId(TID.player)).toHaveClass(/\bopen\b/);
    await page.getByTestId(TID.keyNoticeClose).click();
    await expect(notice).toBeHidden();
  });

  test("unlock with the right key changes content, not the frame", async ({ page }) => {
    await preparePage(page, scenario(390, 844, "light", "de", { withKey: false }));
    await waitReady(page);
    const before = await frame(page, FIXED);
    const publicEpisodes = await page.getByTestId(TID.heroTimeline).innerText();
    await openTools(page);
    await page.getByTestId(TID.keyOpen).scrollIntoViewIfNeeded();
    await page.getByTestId(TID.keyOpen).click();
    await page.locator("#radio-key-input").fill("e2e-poc-key");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId(TID.keyDialog)).toBeHidden();
    await expect(page.getByTestId(TID.heroTimeline)).not.toHaveText(publicEpisodes);
    expect(await frame(page, FIXED), "unlock").toEqual(before);
  });
});

// ---------- needle sweep, RDS, token ----------
test.describe("tune sweep", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("needle takes 520 ms with ease-in-out, name and RDS appear at the end", async ({ page }) => {
    await preparePage(page, scenario(1280, 800, "light"));
    await waitReady(page);
    const result = await page.evaluate(async (id) => {
      const nd = document.querySelector<HTMLElement>(".dial8 .nd");
      const name = document.querySelector<HTMLElement>(".sname");
      const button = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!nd || !name || !button) throw new Error("missing");
      const pos = (): number => {
        const m = /translateX\(([\d.]+)%\)/.exec(nd.style.transform);
        return m ? Number(m[1]) / 100 : 0;
      };
      const t0 = performance.now();
      button.click();
      let mid = -1;
      let end = -1;
      await new Promise<void>((resolveFrame) => {
        const tick = (): void => {
          const t = performance.now() - t0;
          if (mid < 0 && t >= 260) mid = pos();
          if (name.textContent && name.textContent.trim() !== "" && name.textContent !== " ") {
            end = t;
            resolveFrame();
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      return { mid, end, final: pos() };
    }, presetId("exp"));
    const finalPos = result.final;
    expect(finalPos).toBeCloseTo((97.3 - 87.5) / 20.5, 3);
    // Quadratic in-out: at half the time the needle is at half the distance.
    expect(result.mid / finalPos).toBeGreaterThan(0.4);
    expect(result.mid / finalPos).toBeLessThan(0.6);
    expect(result.end).toBeGreaterThan(500);
    expect(result.end).toBeLessThan(700);
    // RDS duration max(9, length * 0.17) seconds.
    const rds = await page.locator(`${ROOT} .rds span`).evaluate((el) => ({
      text: el.getAttribute("data-text") ?? "",
      dur: (el as HTMLElement).style.getPropertyValue("--dur"),
    }));
    expect(rds.dur).toBe(`${Math.max(9, rds.text.length * 0.17)}s`);
  });

  test("a second click supersedes the first (token)", async ({ page }) => {
    await preparePage(page, scenario(1280, 800, "light"));
    await waitReady(page);
    await page.getByTestId(presetId("role")).click({ noWaitAfter: true });
    await page.getByTestId(presetId("lang")).click({ noWaitAfter: true });
    await expect(page.locator(`${ROOT} .sname`)).toHaveText(/Sprachen/);
    await page.waitForTimeout(700);
    await expect(page.locator(`${ROOT} .sname`)).toHaveText(/Sprachen/);
  });

  test("reduced motion: no sweep, immediate result", async ({ page }) => {
    await preparePage(page, scenario(1280, 800, "light", "de", { reducedMotion: true }));
    await waitReady(page);
    const ms = await page.evaluate(async (id) => {
      const name = document.querySelector<HTMLElement>(".sname");
      const button = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!name || !button) throw new Error("missing");
      const t0 = performance.now();
      button.click();
      await new Promise((r) => setTimeout(r, 0));
      return { ms: performance.now() - t0, text: name.textContent ?? "" };
    }, presetId("exp"));
    expect(ms.ms).toBeLessThan(100);
    expect(ms.text).toMatch(/Erfahrung/);
  });
});

// ---------- scroll lock only while the radio is mounted ----------
test.describe("scroll lock", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("only on the radio; /classic stays untouched", async ({ page }) => {
    await preparePage(page, scenario(1280, 800, "light"));
    await waitReady(page);
    await expect(page.locator("html")).toHaveClass(/radio-lock/);
    // The footer no longer links to /classic: navigate directly.
    await page.goto("/classic");
    await expect(page).toHaveURL(/\/classic$/);
    await expect(page.locator("html")).not.toHaveClass(/radio-lock/);
    await expect(page.locator("body")).not.toHaveClass(/radio-lock/);
    await page.goBack();
    await expect(page.locator("html")).toHaveClass(/radio-lock/);
  });
});

// ---------- a11y ----------
for (const theme of ["light", "dark"] as const) {
  for (const lang of ["de", "en"] as const) {
    test(`axe is clean (${theme}, ${lang}), dialog included`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await preparePage(page, scenario(1280, 800, theme, lang));
      await waitReady(page);
      await expectA11yClean(page);
      await page.getByTestId(TID.keyOpen).click();
      await expect(page.getByTestId(TID.keyDialog)).toBeVisible();
      await expectA11yClean(page);
    });
  }
}

test("DE and EN: no missing translation keys on the home", async ({ page }) => {
  for (const lang of ["de", "en"] as const) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await preparePage(page, scenario(1280, 800, "light", lang));
    await waitReady(page);
    const text = await page.locator(ROOT).innerText();
    expect(text, lang).not.toMatch(/radiohome\.|radiodomain\./);
  }
});
