import { expect, test, type Page } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";
import { measure } from "./helpers/geometry";
import { HARNESS, noPageScroll, prepare } from "./helpers/player-harness";
import { openTime } from "./helpers/time-steps";
import { POC_KEY, pocCvBody } from "./helpers/poc-data";
import { TID, laneId } from "../../src/radio/testids";

// Time travel (strand time travel): flip clock, lanes with filter, scrub and warp,
// stage and the two fixed media tiles. Runs on the player harness with the POC
// fixture (mocked /api/cv/), no backend. Geometry reference: POC (__poc__/geometry.json).

/** Fixed zones: none of them may move at any step. */
const FIXED = [
  ".pl .phead",
  ".pl .fl",
  ".pl .dgs",
  ".pl .tlbox",
  ".pl .tl",
  ".pl .lnl",
  ".pl .bars",
  '[data-testid="radio-player-body"]',
  ".pl .pcap",
  ".pl .prog",
  ".pl .pctl",
  `[data-testid="${TID.playerClose}"]`,
  `[data-testid="${TID.playerPrev}"]`,
  `[data-testid="${TID.playerPlay}"]`,
  `[data-testid="${TID.playerNext}"]`,
  ".pl .media",
  ".pl .media .md:nth-child(1)",
  ".pl .media .md:nth-child(2)",
];

/** Wait for the hand-over (blur out and in) and every finite animation and transition. */
async function settled(page: Page): Promise<void> {
  await expect(page.locator(".pl .pbody.out")).toHaveCount(0);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

/**
 * Boxes of the fixed zones. The media tiles sit below the text on narrow screens, so
 * their y follows the text of the chapter (as in the POC); x, width and height are fixed.
 */
async function snapshot(page: Page) {
  const boxes = await measure(page, FIXED);
  return Object.fromEntries(
    Object.entries(boxes).map(([sel, box]) => [
      sel,
      sel.includes(".media") && box !== null ? [box[0], box[2], box[3]] : box,
    ]),
  );
}

/** Record the text of the flip clock with timestamps [ms] since the call. */
async function recordFlip(page: Page): Promise<void> {
  await page.evaluate(() => {
    const dgs = document.querySelector('[data-testid="radio-flip"]') as HTMLElement;
    const t0 = performance.now();
    const log: { t: number; v: string }[] = [];
    (window as unknown as { __flip: typeof log }).__flip = log;
    const read = (): string => (dgs.textContent ?? "").replace(/\s+/g, "");
    let last = read();
    new MutationObserver(() => {
      const v = read();
      if (v !== last) {
        last = v;
        log.push({ t: performance.now() - t0, v });
      }
    }).observe(dgs, { childList: true, characterData: true, subtree: true });
  });
}

const flipLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __flip: { t: number; v: string }[] }).__flip);

for (const [prefix, width, height] of [
  ["mob", 390, 844],
  ["desk", 1280, 800],
] as const) {
  const mob = prefix === "mob";
  test.describe(`time travel ${prefix}`, () => {
    test.use({ viewport: { width, height } });

    test("geometry of the POC: head, lanes, flip digit, stage, media", async ({ page }) => {
      await openTime(page);
      const g = await measure(page, [
        ".pl .phead",
        ".pl .tlbox",
        ".pl .tl",
        ".pl .dg",
        ".stage",
        ".pl .media",
        '[data-testid="radio-player-body"]',
      ]);
      const x = mob ? 0 : (width - 1080) / 2;
      const w = mob ? width : 1080;
      const phead = g[".pl .phead"];
      const tlbox = g[".pl .tlbox"];
      expect(phead?.[0]).toBe(x);
      expect(phead?.[1]).toBe(0);
      expect(phead?.[3]).toBeCloseTo(mob ? 82.78 : 91.66, 1);
      // Five lanes (#138): one row more than the POC box (122 / 140 px).
      expect(tlbox).toEqual([x, phead?.[3], w, mob ? 146 : 168.5]);
      expect(g[".pl .tl"]?.[3]).toBe(mob ? 142 : 164.5);
      expect(g[".pl .dg"]?.[2]).toBeCloseTo(mob ? 26.52 : 31.55, 1);
      expect(g[".pl .dg"]?.[3]).toBeCloseTo(mob ? 48.78 : 57.66, 1);
      const stage = g[".stage"];
      const media = g[".pl .media"];
      if (mob) {
        expect(stage?.map((v) => Math.round(v))).toEqual([18, 233, 354, 241]);
        expect(media?.map((v) => Math.round(v))).toEqual([18, 346, 354, 128]);
      } else {
        // POC: stage centred in the body (y 277). Deliberate deviation (#136): the stage is
        // anchored at the top of the body, so the distance to the lanes never changes.
        const pbody = g['[data-testid="radio-player-body"]'];
        expect(stage?.[1]).toBeCloseTo((pbody?.[1] ?? 0) + 4, 1);
        expect([stage?.[0], stage?.[2], Math.round(stage?.[3] ?? 0)]).toEqual([120, 1040, 305]);
        expect([Math.round(media?.[0] ?? 0), Math.round(media?.[2] ?? 0)]).toEqual([693, 467]);
        expect(media?.[1]).toBe(stage?.[1]);
        expect(Math.round(media?.[3] ?? 0)).toBe(305);
      }
      await noPageScroll(page);
    });

    test("0 px at filter, scrub, warp and key navigation", async ({ page }) => {
      await openTime(page);
      const before = await snapshot(page);
      const steps: [string, () => Promise<void>][] = [
        ["filter hobby", () => page.getByTestId(laneId("hobby")).click()],
        ["filter work", () => page.getByTestId(laneId("work")).click()],
        ["filter all", () => page.getByTestId(laneId("work")).click()],
        ["next", () => page.getByTestId(TID.playerNext).click()],
        [
          "key end",
          async () => {
            await page.locator(".pl .bars").focus();
            await page.keyboard.press("End");
          },
        ],
        ["key home", () => page.keyboard.press("Home")],
        [
          "scrub",
          async () => {
            const box = await page.locator(".pl .bars").boundingBox();
            if (box === null) throw new Error("no bars");
            await page.mouse.move(box.x + 10, box.y + 16);
            await page.mouse.down();
            for (let i = 1; i <= 8; i++) {
              await page.mouse.move(box.x + (box.width * i) / 8 - 4, box.y + 16 + (i % 3) * 20);
            }
            await page.mouse.up();
          },
        ],
        [
          "warp",
          async () => {
            const next = await page.getByTestId(TID.playerNext).boundingBox();
            if (next === null) throw new Error("no next");
            await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2);
            await page.mouse.down();
            await page.waitForTimeout(900);
            await page.mouse.up();
          },
        ],
      ];
      for (const [name, run] of steps) {
        await run();
        await page.waitForTimeout(300);
        await settled(page);
        expect(await snapshot(page), `after ${name}`).toEqual(before);
        await noPageScroll(page);
      }
    });

    test("filter: chips, hobby only, back to all keeps the chapter", async ({ page }) => {
      await openTime(page);
      const hobby = page.getByTestId(laneId("hobby"));
      const work = page.getByTestId(laneId("work"));
      await expect(page.locator(".pl .ln[aria-pressed=true]")).toHaveCount(5);
      await hobby.click();
      await expect(page.locator(".pl .ln[aria-pressed=true]")).toHaveCount(1);
      await expect(hobby).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".pl .bar.off, .pl .d.off").first()).toBeAttached();
      await page.waitForTimeout(520);
      await expect(page.locator(".stage .chip")).toHaveText("Hobby");
      await expect(page.locator(".pl .cap")).toContainText("Folge 1/");
      // single selection: one tap on another lane switches, the previous one is off
      await work.click();
      await expect(work).toHaveAttribute("aria-pressed", "true");
      await expect(hobby).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".pl .ln[aria-pressed=true]")).toHaveCount(1);
      await page.waitForTimeout(520);
      await expect(page.locator(".stage .chip")).toHaveText("Beruf");
      await work.click();
      await expect(page.locator(".pl .ln[aria-pressed=true]")).toHaveCount(5);
    });

    test("flip clock: .22 s ease-out, roll in at most 7 steps within 380 ms", async ({ page }) => {
      await openTime(page);
      const dg = page.locator(".pl .dg").nth(3);
      await page.getByTestId(laneId("hobby")).click();
      await expect
        .poll(async () =>
          dg.evaluate((el) => {
            const s = getComputedStyle(el);
            return `${s.animationName}|${s.animationDuration}|${s.animationTimingFunction}`;
          }),
        )
        .toBe("radio-flip|0.22s|ease-out");
      await page.waitForTimeout(500);
      // 1985 (first hobby) -> far year: tap on a work chip, then record the roll
      await page.getByTestId(laneId("hobby")).click();
      await page.waitForTimeout(500);
      await recordFlip(page);
      await page.getByTestId(laneId("work")).click();
      await page.waitForTimeout(700);
      const log = await flipLog(page);
      expect(log.length).toBeGreaterThan(0);
      expect(log.length).toBeLessThanOrEqual(7 * 4);
      const years = [...new Set(log.map((e) => e.v))];
      expect(years.length).toBeLessThanOrEqual(7);
      expect(log[log.length - 1]?.t ?? 0).toBeGreaterThan(300);
      expect(log[log.length - 1]?.t ?? 0).toBeLessThan(520);
    });

    test("warp: 420 ms hold, one year per 60 ms, then jump to the chapter", async ({ page }) => {
      await openTime(page);
      const next = await page.getByTestId(TID.playerNext).boundingBox();
      if (next === null) throw new Error("no next");
      await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2);
      await recordFlip(page);
      await page.mouse.down();
      await page.waitForTimeout(1100);
      await page.mouse.up();
      const log = await flipLog(page);
      const years = log.map((e) => Number(e.v)).filter((v) => v > 0);
      expect(years.length).toBeGreaterThan(5);
      expect(log[0]?.t ?? 0).toBeGreaterThan(420);
      expect(log[0]?.t ?? 0).toBeLessThan(620);
      const steps = years.slice(0, 8).map((y, i, a) => (i === 0 ? 1 : y - (a[i - 1] ?? y)));
      expect(steps.every((d) => d === 1)).toBe(true);
      const dt = log.slice(1, 8).map((e, i) => e.t - (log[i]?.t ?? 0));
      const mean = dt.reduce((a, b) => a + b, 0) / dt.length;
      expect(mean).toBeGreaterThan(50);
      expect(mean).toBeLessThan(80);
    });

    test("role slider: attributes follow the chapter, keys step", async ({ page }) => {
      await openTime(page);
      const slider = page.getByRole("slider", {
        name: /Zeitreise: Folge wählen|Time travel: choose an episode/,
      });
      await expect(slider).toHaveAttribute("aria-valuemin", "1984");
      await expect(slider).toHaveAttribute("aria-valuenow", "1984");
      await expect(slider).toHaveAttribute("aria-valuetext", /Folge 1 von \d+: Grundschule/);
      await slider.focus();
      await page.keyboard.press("ArrowRight");
      await expect(slider).not.toHaveAttribute("aria-valuenow", "1984");
      await expect(slider).toHaveAttribute("aria-valuetext", /Folge 2 von/);
      await page.keyboard.press("End");
      await expect(slider).toHaveAttribute("aria-valuetext", /Folge (\d+) von \1:/);
      await page.keyboard.press("Home");
      await expect(slider).toHaveAttribute("aria-valuenow", "1984");
      await page.keyboard.press("Escape");
      await expect(page.locator(".pl.open")).toHaveCount(0);
    });
  });
}

test.describe("time travel variants", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const theme of ["light", "dark"] as const) {
    for (const lang of ["de", "en"] as const) {
      test(`axe ${theme} ${lang}`, async ({ page }) => {
        await openTime(page, { theme, lang });
        await expect(page.locator(".pl .cap")).toContainText(
          lang === "de" ? "Folge 1/" : "Episode 1/",
        );
        await expect(page.locator(".stage .chip")).toHaveText(
          lang === "de" ? "Ausbildung" : "Education",
        );
        await expectA11yClean(page);
        await page.getByTestId(laneId("hobby")).click();
        await page.waitForTimeout(520);
        await expectA11yClean(page);
      });
    }
  }

  test("reduced motion: no flip animation, no hand-over blur", async ({ page }) => {
    await openTime(page, { reduced: true });
    await page.getByTestId(TID.playerNext).click();
    await page.waitForTimeout(100);
    await expect(page.locator(".pl .dg.flip")).toHaveCount(0);
    await expect(page.locator(".pl .pbody.out")).toHaveCount(0);
    await expect(page.locator(".pl .dgs")).toContainText("1985");
  });

  test("media: only the cover without key, no URL in storage", async ({ page }) => {
    await prepare(page);
    await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
      const withKey = new URL(route.request().url()).searchParams.get("key") === POC_KEY;
      const body = pocCvBody(withKey) as { chapters: { id: number; media: unknown[] }[] };
      const first = body.chapters.find((c) => c.id === 1);
      if (first !== undefined) {
        first.media = [
          { id: 1, role: "cover", kind: "image", url: "/media-test/cover.png", alt_text: "Cover" },
          {
            id: 2,
            role: "gallery",
            kind: "image",
            url: withKey ? "/media-test/g.png" : null,
            alt_text: "G",
          },
        ];
      }
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.route("**/media-test/*.png", (route) =>
      route.fulfill({
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
          "base64",
        ),
      }),
    );
    // `prepare` stores the key before every load; remove it again, then reload without key.
    await page.addInitScript(() => localStorage.removeItem("mycv:access_key"));
    await page.goto(HARNESS);
    await expect(page.getByTestId(TID.heroTimeline)).toBeVisible();
    await page.getByTestId(TID.heroTimeline).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await expect(page.getByTestId("radio-media-img-1")).toBeVisible();
    await expect(page.getByTestId("radio-media-img-2")).toHaveCount(0);
    // No media for tile 2: the frame is reserved but invisible (no placeholder).
    await expect(page.getByTestId("radio-media-tile-2")).toBeAttached();
    await expect(page.getByTestId("radio-media-tile-2")).toBeHidden();
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(stored).not.toContain("media-test");
  });

  test("media: a broken image keeps the frame (0 px) and shows the notice", async ({ page }) => {
    await prepare(page);
    await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
      const body = pocCvBody(true) as { chapters: { id: number; media: unknown[] }[] };
      const first = body.chapters.find((c) => c.id === 1);
      if (first !== undefined) {
        first.media = [
          { id: 1, role: "cover", kind: "image", url: "/media-test/broken.png", alt_text: "x" },
        ];
      }
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.route("**/media-test/broken.png", (route) => route.fulfill({ status: 404 }));
    await page.reload();
    await expect(page.getByTestId(TID.heroTimeline)).toBeVisible();
    await page.getByTestId(TID.heroTimeline).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await page.waitForTimeout(450);
    await expect(page.getByTestId("radio-media-missing")).toBeVisible();
    const before = await snapshot(page);
    await page.waitForTimeout(600);
    expect(await snapshot(page)).toEqual(before);
    await noPageScroll(page);
  });

  test("milestones: own lane, drawn as a point, only the start date, box unchanged", async ({
    page,
  }) => {
    await prepare(page);
    await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
      const body = pocCvBody(true) as { chapters: Record<string, unknown>[] };
      const first = body.chapters.find((c) => c.id === 1);
      body.chapters.push({
        ...first,
        id: 901,
        kind: "milestone",
        subtype: "award",
        title: "Geboren",
        title_de: "Geboren",
        short_title: "",
        short_title_de: "",
        organisation: "",
        media: [],
        certificates: [],
        start: "1976-11-11",
        start_precision: "day",
        // A stale end must never show (the backend clears it, the display ignores it).
        end: "1980-01-31",
        end_precision: "month",
        visibility: "public",
      });
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.reload();
    await expect(page.getByTestId(TID.heroTimeline)).toBeVisible();
    await page.getByTestId(TID.heroTimeline).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await page.waitForTimeout(450);
    const tlbox = await measure(page, [".pl .tlbox"]);
    const vw = page.viewportSize()?.width ?? 1280;
    expect(tlbox[".pl .tlbox"]?.[3]).toBe(vw < 820 ? 146 : 168.5);
    await expect(page.getByTestId(laneId("milestone"))).toHaveText("Meilensteine");
    const mark = page.locator('.pl .bars [data-id="901"]');
    await expect(mark).toHaveClass(/\bd\b/);
    await expect(page.locator(".pl .bars .bar[data-id='901']")).toHaveCount(0);
    // Fourth row: its centre lies in the last quarter of the rows area.
    const rows = await measure(page, [".pl .bars"]);
    const bars = rows[".pl .bars"];
    const m = await mark.boundingBox();
    if (bars === null || bars === undefined || m === null) throw new Error("no boxes");
    const rowh = (bars[3] - 22) / 4;
    expect(Math.floor((m.y + m.height / 2 - bars[1]) / rowh)).toBe(3);
    // Slim bars: every bar is at most 6 px high before the active scale.
    const heights = await page
      .locator(".pl .bars .bar:not(.cur)")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(Math.max(...heights)).toBeLessThanOrEqual(6.01);
    await page.getByTestId(laneId("milestone")).click();
    await expect(page.locator(".pl .stage .when")).toHaveText("11. November 1976");
    await expect(page.locator(".pl .pcap")).not.toContainText(/seit|heute|1980/);
    await noPageScroll(page);
  });
});
