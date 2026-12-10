import { expect, test } from "@playwright/test";
import { measure } from "./helpers/geometry";
import { clickTool } from "./helpers/home-tools";
import { ZONES, next, noPageScroll, openPreset, prepare } from "./helpers/player-harness";
import { TID } from "../../src/radio/testids";

// Real (classic) scrollbars: the player must not move or change its content width.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

for (const [prefix, width, height] of [
  ["mob", 390, 844],
  ["desk", 1280, 800],
] as const) {
  test.describe(`stability ${prefix}`, () => {
    test.use({ viewport: { width, height } });

    test("nothing moves over all stations, AUTO/MANUAL, language, theme and the end", async ({
      page,
    }) => {
      await prepare(page);
      await openPreset(page, "role");
      const before = await measure(page, ZONES);
      const check = async (step: string): Promise<void> => {
        expect(await measure(page, ZONES), step).toEqual(before);
        await noPageScroll(page);
      };
      for (let i = 0; i < 6; i++) {
        await check(`station ${i + 1}`);
        await page.getByTestId(TID.playerPlay).click();
        await check(`station ${i + 1} auto`);
        await page.getByTestId(TID.playerPlay).click();
        await next(page);
      }
      await expect(page.getByTestId("radio-player-end")).toBeVisible();
      await check("end");
      // language and theme are changed on the home; the zones stay where they were
      for (const id of [TID.lang, TID.theme]) {
        await page.getByTestId(TID.playerClose).click();
        await expect(page.locator(".pl.open")).toHaveCount(0);
        await clickTool(page, id);
        await page.getByTestId(TID.start).click();
        await expect(page.locator(".pl.open")).toBeVisible();
        await page.waitForTimeout(450);
        await page.getByTestId(TID.playerPlay).click(); // pause: no auto change while measuring
        await check(`after ${id}`);
      }
    });
  });
}

test.describe("scroll gutter", () => {
  test.use({ viewport: { width: 390, height: 600 } });

  test("the scrolling body keeps the content width", async ({ page }) => {
    await prepare(page);
    await openPreset(page, "exp");
    await expect(page.getByTestId("radio-player-body")).toHaveClass(/scrolls/);
    const widthOf = (): Promise<number> =>
      page.locator(".pl .cx").evaluate((e) => e.getBoundingClientRect().width);
    const scrolling = await widthOf();
    for (let i = 0; i < 3; i++) await next(page);
    // the language station fits without scrolling
    await expect(page.getByTestId("radio-player-body")).not.toHaveClass(/scrolls/);
    expect(await widthOf()).toBe(scrolling);
    await noPageScroll(page);
  });
});
