import { expect, test, type Page } from "@playwright/test";
import { clickTool } from "./helpers/home-tools";
import { makeDeterministic } from "./helpers/geometry";
import { pocCvBody } from "./helpers/poc-data";
import { TID, laneId } from "../../src/radio/testids";

// Spoken track of the real radio (U5 wave 1, docs/concept/audio-contract.md section 7):
// `GET /api/cv/` is mocked with an `audio` block, `window.Audio` is replaced by a fake that
// records `src` at every play() and fires `ended` shortly after, and a fake AudioContext
// records the noise bursts (whistle at 1500 Hz). No backend data, no real audio.

const clip = (name: string): string => `/media-e2e/audio/${name}.mp3`;

/** Audio block: EN clips for the public chapters (not 14), the intros all and work, the outro. */
const AUDIO = {
  show: true,
  timetravel: true,
  langs: ["de", "en"],
  stations: { role: { de: clip("role-de"), en: clip("role-en") } },
  chapters: Object.fromEntries(
    [1, 5, 12, 13, 17, 19, 21].map((id) => [String(id), { en: clip(`c${id}-en`) }]),
  ),
  intro: {
    all: { en: clip("intro-all-en") },
    work: { en: clip("intro-work-en"), de: clip("intro-work-de") },
  },
  outro: { en: clip("outro-en") },
};

interface Recorded {
  created: number;
  plays: string[];
  bursts: number;
}

/** Mock the CV with `audio`, replace Audio and AudioContext, open the radio in English. */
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
    const rec = { created: 0, plays: [] as string[], bursts: 0 };
    (window as unknown as { __rec: typeof rec }).__rec = rec;

    class FakeAudio extends EventTarget {
      src = "";
      preload = "auto";
      constructor() {
        super();
        rec.created += 1;
      }
      play(): Promise<void> {
        const src = this.src;
        rec.plays.push(src);
        setTimeout(() => {
          if (this.src === src) this.dispatchEvent(new Event("ended"));
        }, 40);
        return Promise.resolve();
      }
      pause(): void {}
      removeAttribute(name: string): void {
        if (name === "src") this.src = "";
      }
      load(): void {}
    }
    (window as unknown as { Audio: unknown }).Audio = FakeAudio;

    const param = (onTarget?: (v: number) => void) => ({
      value: 0,
      setTargetAtTime(v: number) {
        onTarget?.(v);
      },
    });
    const node = () => ({ connect: () => undefined });
    class FakeContext {
      sampleRate = 8000;
      currentTime = 0;
      destination = {};
      state = "running";
      createGain() {
        return { ...node(), gain: param() };
      }
      createBiquadFilter() {
        return { ...node(), type: "", frequency: param() };
      }
      createOscillator() {
        // The burst sets the whistle to 1500 Hz (engine.burst); nothing else does.
        return {
          ...node(),
          type: "",
          frequency: param((v) => {
            if (v === 1500) rec.bursts += 1;
          }),
          start: () => undefined,
        };
      }
      createBuffer(_c: number, length: number) {
        const data = new Float32Array(length);
        return { getChannelData: () => data };
      }
      createBufferSource() {
        return { ...node(), buffer: null, loop: false, start: () => undefined };
      }
      resume() {
        return Promise.resolve();
      }
    }
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
  });
  await page.goto("/");
  await expect(page.getByTestId(TID.heroTimeline)).not.toHaveAttribute("aria-disabled", "true");
}

const recorded = (page: Page): Promise<Recorded> =>
  page.evaluate(() => (window as unknown as { __rec: Recorded }).__rec);

async function waitPlays(page: Page, plays: string[]): Promise<void> {
  await expect.poll(async () => (await recorded(page)).plays).toEqual(plays);
}

/** Time travel, filter on work, then Next through all work episodes to the end. */
async function filteredTimeTravel(page: Page, onStep: () => Promise<void>): Promise<void> {
  await page.getByTestId(TID.heroTimeline).click();
  await expect(page.locator(".pl.open")).toBeVisible();
  await onStep();
  await page.getByTestId(laneId("work")).click();
  await onStep();
  const ended = page.locator(".pl [data-testid='radio-player-again']");
  for (let i = 0; i < 7 && !(await ended.isVisible()); i += 1) {
    await page.getByTestId(TID.playerNext).click();
    await onStep();
  }
  await expect(ended).toBeVisible();
}

/** Bursts of the steps above: one per filter change and per automatic Next to an episode (not the open, not the end). */
const BURSTS = 1 + 6;

test.describe("radio audio", () => {
  test("enabled: intro, filter intro, episodes in order, outro; bursts unchanged", async ({
    page,
  }) => {
    await load(page, AUDIO);
    const expected: string[][] = [
      [clip("intro-all-en"), clip("c1-en")],
      [clip("intro-work-en"), clip("c5-en")],
      [clip("c12-en")],
      [clip("c13-en")],
      [], // chapter 14 has no clip: skipped
      [clip("c17-en")],
      [clip("c19-en")],
      [clip("c21-en")],
      [clip("outro-en")],
    ];
    let step = 0;
    const plays: string[] = [];
    await filteredTimeTravel(page, async () => {
      plays.push(...(expected[step] ?? []));
      step += 1;
      await waitPlays(page, plays);
    });
    expect(step).toBe(expected.length);
    const rec = await recorded(page);
    expect(rec.created).toBe(1);
    expect(rec.bursts).toBe(BURSTS);
  });

  test("enabled: station clip in the show", async ({ page }) => {
    await load(page, AUDIO);
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await waitPlays(page, [clip("role-en")]);
  });

  test("show off: no station clip in the show", async ({ page }) => {
    await load(page, { ...AUDIO, show: false, stations: {} });
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await page.waitForTimeout(500);
    const rec = await recorded(page);
    expect(rec.created).toBe(0);
    expect(rec.plays).toEqual([]);
  });

  for (const [name, audio] of [
    ["null", null],
    ["switched off", { ...AUDIO, show: false, timetravel: false }],
    ["time travel off", { ...AUDIO, timetravel: false, chapters: {}, intro: {}, outro: {} }],
  ] as const) {
    test(`disabled (${name}): no Audio element, bursts unchanged`, async ({ page }) => {
      await load(page, audio);
      await filteredTimeTravel(page, () => Promise.resolve());
      const rec = await recorded(page);
      expect(rec.created).toBe(0);
      expect(rec.plays).toEqual([]);
      expect(rec.bursts).toBe(BURSTS);
    });
  }

  test("muted: no speech and no noise", async ({ page }) => {
    await load(page, AUDIO);
    await clickTool(page, TID.sound);
    await filteredTimeTravel(page, () => Promise.resolve());
    const rec = await recorded(page);
    expect(rec.created).toBe(0);
    expect(rec.plays).toEqual([]);
    expect(rec.bursts).toBe(0);
  });
});
