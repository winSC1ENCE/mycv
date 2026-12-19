import { expect, test, type Page } from "@playwright/test";
import { makeDeterministic } from "./helpers/geometry";
import { pocCvBody } from "./helpers/poc-data";
import { TID } from "../../src/radio/testids";

// Clip length and seeking in the show (U5): `GET /api/cv/` is mocked with an audio block
// whose role clip lasts 61 s, `window.Audio` is a fake that never ends and records every
// position it is moved to. No backend data, no real audio.

const ROLE = "/media-e2e/audio/role-en.mp3";
const AUDIO = {
  show: true,
  timetravel: false,
  langs: ["en"],
  stations: { role: { en: ROLE } },
  chapters: {},
  intro: {},
  outro: {},
  durations: { [ROLE]: 61000 },
};

async function load(page: Page, audio: unknown): Promise<void> {
  await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...pocCvBody(false), audio }),
    });
  });
  await makeDeterministic(page);
  await page.addInitScript(() => {
    localStorage.setItem("mycv:radio-theme", "light");
    localStorage.setItem("mycv:locale", "en");
    const seeks: number[] = [];
    (window as unknown as { __seeks: number[] }).__seeks = seeks;
    class FakeAudio extends EventTarget {
      src = "";
      preload = "auto";
      duration = Number.NaN;
      private time = 0;
      get currentTime(): number {
        return this.time;
      }
      set currentTime(value: number) {
        this.time = value;
        seeks.push(value);
      }
      play(): Promise<void> {
        return Promise.resolve();
      }
      pause(): void {}
      removeAttribute(name: string): void {
        if (name === "src") this.src = "";
      }
      load(): void {}
    }
    (window as unknown as { Audio: unknown }).Audio = FakeAudio;
  });
  await page.goto("/");
  await expect(page.getByTestId(TID.start)).toBeVisible();
}

const total = (page: Page) => page.locator(".pl .prog .tm").nth(1);
const seeks = (page: Page): Promise<number[]> =>
  page.evaluate(() => (window as unknown as { __seeks: number[] }).__seeks);

test.describe("radio seek", () => {
  test("a station with a clip lasts as long as the clip; the bar seeks the clip", async ({
    page,
  }) => {
    await load(page, AUDIO);
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await expect(total(page)).toHaveText("1:01");
    const bar = page.getByTestId("radio-player-seek");
    await expect(bar).toHaveAttribute("role", "slider");
    const box = await bar.boundingBox();
    if (box === null) throw new Error("no bar");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(async () => (await seeks(page)).at(-1) ?? 0).toBeGreaterThan(25);
    await expect.poll(async () => (await seeks(page)).at(-1) ?? 99).toBeLessThan(36);
    // Keyboard: End jumps to the end of the clip. The player moves the focus to its close
    // button 400 ms after opening, so wait for that before focusing the bar.
    await expect(page.locator(".pl :focus")).toHaveCount(1);
    await expect(async () => {
      await bar.focus();
      await page.keyboard.press("End");
      expect((await seeks(page)).at(-1)).toBe(61);
    }).toPass();
    await expect(page.getByTestId(TID.playerNext)).toBeVisible();
  });

  test("without audio a station keeps its text duration", async ({ page }) => {
    await load(page, null);
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await expect(total(page)).not.toHaveText("1:01");
    await expect(total(page)).toHaveText(/^0:\d\d$/);
  });
});
