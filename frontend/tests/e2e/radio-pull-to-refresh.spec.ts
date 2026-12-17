import { expect, test, type Page } from "@playwright/test";
import { next, openPreset, prepare } from "./helpers/player-harness";
import { TID } from "../../src/radio/testids";

// #160: the native pull-to-refresh stays available on the home (vertical overscroll "auto",
// horizontal "none") and is off while the player or the time travel is open. The real pull
// gesture cannot be emulated in Playwright; the computed style is what the browser acts on.
// Manual acceptance on iOS Safari and Android Chrome: see docs/concept/radio-poc-port.md.
test.use({ viewport: { width: 390, height: 844 } });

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

test("home allows vertical overscroll, horizontal stays off", async ({ page }) => {
  await prepare(page);
  const o = await overscroll(page);
  expect(o).toEqual({ html: "none/auto", body: "none/auto", app: "none/auto" });
});

test("an open player switches vertical overscroll off, closing it restores it", async ({
  page,
}) => {
  await prepare(page);
  await openPreset(page, "role");
  expect(await overscroll(page)).toMatchObject({ html: "none/none", body: "none/none" });
  await next(page);
  expect(await overscroll(page)).toMatchObject({ html: "none/none" });
  await page.getByTestId(TID.playerClose).click();
  await expect(page.locator(".pl.open")).toHaveCount(0);
  expect(await overscroll(page)).toEqual({
    html: "none/auto",
    body: "none/auto",
    app: "none/auto",
  });
});
