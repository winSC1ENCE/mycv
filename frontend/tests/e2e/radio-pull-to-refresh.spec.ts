import { expect, test, type Page } from "@playwright/test";
import { preparePage } from "./helpers/radio-steps";
import { TID, presetId } from "../../src/radio/testids";

// #160: the native pull-to-refresh stays available on the home (vertical overscroll "auto",
// horizontal "none") and is off while the player or the time travel is open. The real pull
// gesture cannot be emulated in Playwright; the computed style is what the browser acts on.
// Manual acceptance on iOS Safari and Android Chrome: see docs/concept/radio-poc-port.md.

async function overscroll(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const read = (el: Element | null): string => {
      if (el === null) return "missing";
      const s = getComputedStyle(el);
      return `${s.overscrollBehaviorX}/${s.overscrollBehaviorY}`;
    };
    return {
      html: read(document.documentElement),
      body: read(document.body),
      app: read(document.querySelector(".radio-root .app")),
    };
  });
}

const HOME = { html: "none/auto", body: "none/auto", app: "none/auto" };

async function openHome(page: Page): Promise<void> {
  await preparePage(page, {
    name: "390x844 light",
    width: 390,
    height: 844,
    theme: "light",
    lang: "de",
    withKey: true,
    reducedMotion: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId(TID.root)).toBeVisible();
  await expect(page.getByTestId(TID.start)).not.toHaveAttribute("aria-disabled", "true");
}

test("home allows vertical overscroll, horizontal stays off", async ({ page }) => {
  await openHome(page);
  expect(await overscroll(page)).toEqual(HOME);
});

test("an open player switches vertical overscroll off, closing it restores it", async ({
  page,
}) => {
  await openHome(page);
  await page.getByTestId(presetId("role")).click();
  await expect(page.locator(".pl.open")).toHaveCount(1);
  await expect
    .poll(() => overscroll(page))
    .toEqual({ html: "none/none", body: "none/none", app: "none/none" });
  await page.getByTestId(TID.playerClose).click();
  await expect(page.locator(".pl.open")).toHaveCount(0);
  await expect.poll(() => overscroll(page)).toEqual(HOME);
});
