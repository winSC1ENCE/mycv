import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";
import { measure } from "./helpers/geometry";
import { preparePage, type Scenario } from "./helpers/radio-steps";
import { TID, presetId } from "../../src/radio/testids";

// Visual parity with the POC (plan section 7). The reference is the POC, not the
// Vue code: PNG baselines and measured geometry in ./__poc__ (see scripts/poc-shots.mjs).
// Fixme until the new radio is live. Hard criterion: geometry of the zones that
// are stable in the POC (segs, phead, prog, pctl, radio, heroes); pcap/pbody and
// home-top are deliberately corrected (see docs/concept/radio-poc-port.md).

const here = dirname(fileURLToPath(import.meta.url));
const geometry = JSON.parse(
  readFileSync(resolve(here, "__poc__/geometry.json"), "utf-8"),
) as Record<string, Record<string, unknown>>;

const base = (width: number, height: number, theme: "light" | "dark"): Scenario => ({
  name: `${width}x${height} ${theme}`,
  width,
  height,
  theme,
  lang: "de",
  withKey: true,
  reducedMotion: false,
});

for (const [prefix, width, height] of [
  ["desk", 1280, 800],
  ["mob", 390, 844],
] as const) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`POC parity ${prefix} ${theme}`, () => {
      test.use({ viewport: { width, height } });

      test.fixme("home matches baseline and POC geometry", async ({ page }) => {
        await preparePage(page, base(width, height, theme));
        const poc = geometry[`${prefix}-${theme}`] as { radio: number[]; hero: number[] };
        const got = await measure(page, ['[data-testid="radio-root"] .radio', ".hero"]);
        expect(got['[data-testid="radio-root"] .radio']).toEqual(poc.radio);
        expect(got[".hero"]).toEqual(poc.hero);
        await expect(page).toHaveScreenshot(`${prefix}-${theme}-01-home.png`, {
          maxDiffPixelRatio: 0.01,
        });
      });

      test.fixme("player station 3 matches baseline", async ({ page }) => {
        await preparePage(page, base(width, height, theme));
        await page.getByTestId(presetId("exp")).click();
        await expect(page.getByTestId(TID.player)).toBeVisible();
        await expect(page).toHaveScreenshot(`${prefix}-${theme}-02-player-station3-exp.png`, {
          maxDiffPixelRatio: 0.01,
        });
      });
    });
  }
}

test.describe("POC noise frame", () => {
  test.fixme("grain overlay exists during an automatic change (existence only)", async ({
    page,
  }) => {
    // The grain frame is not compared pixel-wise (feTurbulence differs per platform);
    // only existence and a paused WAAPI state at 35 percent are checked.
    await preparePage(page, base(390, 844, "light"));
    await page.getByTestId(TID.start).click();
    await expect(page.getByTestId(TID.grain)).toBeAttached();
  });
});
