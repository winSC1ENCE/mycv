import { expect, type Page } from "@playwright/test";
import { makeDeterministic } from "./geometry";
import { mockPocCv, POC_KEY } from "./poc-data";
import { TID, presetId } from "../../../src/radio/testids";

// Shared helpers of the player specs. The specs run against the harness page
// /tests/e2e/harness/player.html (stub home plus the real overlay, POC tokens,
// /api/cv/ mocked with the POC fixture); no backend needed.

export const HARNESS = "/tests/e2e/harness/player.html";
export const ZONES = [
  ".pl .segs",
  ".pl .phead",
  '[data-testid="radio-player-body"]',
  ".pl .pcap",
  ".pl .prog",
  ".pl .pctl",
  `[data-testid="${TID.playerClose}"]`,
  `[data-testid="${TID.playerPrev}"]`,
  `[data-testid="${TID.playerPlay}"]`,
  `[data-testid="${TID.playerNext}"]`,
  '[data-testid="radio-player-sound"]',
];

export interface Options {
  theme?: "light" | "dark";
  lang?: "de" | "en";
  reduced?: boolean;
}

export async function prepare(page: Page, options: Options = {}): Promise<void> {
  await mockPocCv(page);
  await makeDeterministic(page);
  await page.addInitScript(
    ([theme, lang, key]) => {
      localStorage.setItem("mycv:radio-theme", theme);
      localStorage.setItem("mycv:locale", lang);
      localStorage.setItem("mycv:access_key", key);
    },
    [options.theme ?? "light", options.lang ?? "de", POC_KEY],
  );
  await page.emulateMedia({ reducedMotion: options.reduced ? "reduce" : "no-preference" });
  await page.goto(HARNESS);
  await expect(page.getByTestId(presetId("exp"))).toBeVisible();
}

/** Open the show at the preset and wait until the player is open and settled. */
export async function openPreset(page: Page, id = "exp"): Promise<void> {
  await page.getByTestId(presetId(id)).click();
  await expect(page.locator(".pl.open")).toBeVisible();
  await page.waitForTimeout(450);
}

export const body = (page: Page) => page.getByTestId("radio-player-body");

/** Next with a pause for the hand-over (230 ms swap plus 220 ms unblur). */
export async function next(page: Page): Promise<void> {
  await page.getByTestId(TID.playerNext).click();
  await page.waitForTimeout(520);
}

export async function noPageScroll(page: Page): Promise<void> {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    bar: window.innerWidth - document.documentElement.clientWidth,
  }));
  expect(state).toEqual({ overflow: 0, bar: 0 });
}
