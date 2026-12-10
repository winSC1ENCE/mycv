import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { measure } from "./helpers/geometry";
import { undoPhoneDeviations } from "./helpers/home-tools";
import { comparePoc } from "./helpers/poc-compare";
import { preparePage, type Scenario } from "./helpers/radio-steps";
import { TID, laneId, presetId } from "../../src/radio/testids";

// Visual parity of the real radio with the POC (plan section 7). The reference is the POC,
// not the Vue code: PNG baselines and measured geometry in ./__poc__ (scripts/poc-shots.mjs).
// Hard criterion: geometry of the zones that are stable in the POC; the pixel comparison
// (max 1 percent) masks the regions that are deliberately corrected (docs/concept/radio-poc-port.md,
// "Abweichungen vom POC"): caption box (always three lines), the content of the body that is
// centred in the remaining height, the rest-time line and the palette button of the POC.

const here = dirname(fileURLToPath(import.meta.url));
const geometry = JSON.parse(
  readFileSync(resolve(here, "__poc__/geometry.json"), "utf-8"),
) as Record<string, Record<string, number[] | Record<string, number[]>>>;

const scenario = (width: number, height: number, theme: "light" | "dark"): Scenario => ({
  name: `${width}x${height} ${theme}`,
  width,
  height,
  theme,
  lang: "de",
  withKey: true,
  reducedMotion: false,
});

const settle = (page: Page, ms = 500): Promise<void> => page.waitForTimeout(ms);

/** Regions that differ on purpose from the POC (excluded from the pixel comparison). */
function masks(page: Page): Locator[] {
  return [
    page.locator(".pl .pcap"),
    page.locator(".pl .prog .rest"),
    page.locator(".pl .pbody"),
    page.locator(".pl .tlbox"),
  ];
}

async function shot(page: Page, name: string, masked: boolean): Promise<void> {
  await settle(page);
  const diff = await comparePoc(page, `${name}.png`, masked ? masks(page) : []);
  expect(diff.sizeMismatch, `${name}: size`).toBe(false);
  expect(diff.ratio, `${name}: ${diff.pixels} pixels differ`).toBeLessThanOrEqual(0.01);
}

for (const [prefix, width, height] of [
  ["desk", 1280, 800],
  ["mob", 390, 844],
] as const) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`POC parity ${prefix} ${theme}`, () => {
      test.use({ viewport: { width, height } });

      test("home, player and time travel match the POC", async ({ page }) => {
        test.setTimeout(120_000);
        const poc = geometry[`${prefix}-${theme}`] as {
          radio: number[];
          hero: number[];
          player: Record<string, number[]>;
          zeit: Record<string, number[]>;
        };
        await preparePage(page, scenario(width, height, theme));
        // #151 phone deviations (tools menu, compact bar) are undone for the POC comparison.
        if (prefix === "mob") await undoPhoneDeviations(page);
        await expect(page.getByTestId(TID.start)).not.toHaveAttribute("aria-disabled", "true");
        await settle(page, 300);

        const root = `[data-testid="${TID.root}"]`;
        const home = await measure(page, [`${root} .radio`, `${root} .hero`]);
        expect(home[`${root} .radio`]).toEqual(poc.radio);
        expect(home[`${root} .hero`]).toEqual(poc.hero);
        await shot(page, `${prefix}-${theme}-01-home`, false);

        await page.getByTestId(presetId("exp")).click();
        await expect(page.locator(".pl.open")).toBeVisible();
        await settle(page, 600); // slide-in (.36 s)
        const zones = await measure(page, [".pl .segs", ".pl .phead", ".pl .prog", ".pl .pctl"]);
        for (const [sel, key] of [
          [".pl .segs", "#segs"],
          [".pl .phead", ".phead"],
          [".pl .prog", "#prog"],
          [".pl .pctl", ".pctl"],
        ] as const) {
          const want = poc.player[key];
          if (want === undefined) continue;
          // x, width and height of the stable zones; y of segs/phead/prog/pctl
          expect(zones[sel], `${sel} geometry`).toEqual(want);
        }
        await shot(page, `${prefix}-${theme}-02-player-station3-exp`, true);

        await page.getByTestId(TID.playerNext).click();
        await shot(page, `${prefix}-${theme}-03-player-after-next`, true);
        await page.getByTestId(TID.playerClose).click();
        await settle(page, 700);

        await page.getByTestId(TID.heroTimeline).click();
        await expect(page.getByTestId(TID.flip)).toBeVisible();
        await shot(page, `${prefix}-${theme}-04-zeitreise`, true);
        await page.getByTestId(laneId("hobby")).click();
        await shot(page, `${prefix}-${theme}-05-zeitreise-filter-life`, true);
        await page.getByTestId(laneId("hobby")).click();
        await settle(page, 300);
        await page.getByTestId(TID.playerNext).click();
        await shot(page, `${prefix}-${theme}-06-zeitreise-next`, true);
      });
    });
  }
}

test.describe("POC noise frame", () => {
  test("grain overlay exists during an automatic change (existence only)", async ({ page }) => {
    // The grain frame is not compared pixel-wise (feTurbulence differs per platform);
    // the player spec checks the paused state at 35 percent.
    await preparePage(page, scenario(390, 844, "light"));
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await expect(page.getByTestId(TID.grain)).toBeAttached();
  });
});
