import { test, expect } from "@playwright/test";
import { measure, pageScrollState } from "./helpers/geometry";
import { STEPS, VIEWPORTS, preparePage, type Scenario } from "./helpers/radio-steps";
import { TID } from "../../src/radio/testids";

// Layout stability (plan section 6/7): every UI step must leave fixed boxes at
// the same place (0 px, unrounded getBoundingClientRect), no page scroll, no
// scrollbar width jump. Marked fixme until the new radio (integration strand)
// is live; the harness already compiles and is listed.

const FIXED_BOXES = [
  `[data-testid="${TID.root}"] .top`,
  `[data-testid="${TID.root}"] .radio`,
  `[data-testid="${TID.root}"] .heroes`,
];

for (const [width, height] of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    const scenario: Scenario = {
      name: `${width}x${height} ${theme}`,
      width,
      height,
      theme,
      lang: "de",
      withKey: false,
      reducedMotion: false,
    };
    test.describe(`layout stability ${scenario.name}`, () => {
      test.use({ viewport: { width, height } });

      test.fixme("fixed boxes stay put over all steps", async ({ page }) => {
        await preparePage(page, scenario);
        const before = await measure(page, FIXED_BOXES);
        for (const step of STEPS) {
          await step.run(page);
          const scroll = await pageScrollState(page);
          expect(scroll.docOverflow, `${step.name}: document scrolls`).toBe(0);
          expect(scroll.scrollbarWidth, `${step.name}: scrollbar width`).toBe(0);
        }
        // Home is visible again (last step closes the player): same boxes as before.
        expect(await measure(page, FIXED_BOXES)).toEqual(before);
      });
    });
  }
}
