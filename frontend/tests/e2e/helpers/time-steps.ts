import { expect, type Page } from "@playwright/test";
import { prepare, type Options } from "./player-harness";
import { TID } from "../../../src/radio/testids";

/** Open the time travel on the player harness and wait until it has settled. */
export async function openTime(page: Page, options: Options = {}): Promise<void> {
  await prepare(page, options);
  await page.getByTestId(TID.heroTimeline).click();
  await expect(page.locator(".pl.open")).toBeVisible();
  await expect(page.getByTestId(TID.flip)).toBeVisible();
  await page.waitForTimeout(450);
}
