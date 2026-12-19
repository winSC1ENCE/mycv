import { test, expect, type Page } from "@playwright/test";
import { pageScrollState } from "./helpers/geometry";
import { clickTool } from "./helpers/home-tools";
import { VIEWPORTS, preparePage, type Scenario } from "./helpers/radio-steps";
import { TID, laneId, presetId } from "../../src/radio/testids";
import { WARP_HOLD_MS, WARP_STEP_MS } from "../../src/radio/core/warp";

// Layout stability (plan sections 6 and 7): every UI step leaves the fixed boxes at the same
// place (0 px, unrounded getBoundingClientRect), the page never scrolls and the scrollbar
// width never jumps (Chromium runs with classic scrollbars, see playwright.config.ts).
// Home boxes are compared with the first measurement, player boxes per mode (the head of the
// time travel is taller than the one of the stations by design).

const ROOT = `[data-testid="${TID.root}"]`;
const HOME_BOXES = [`${ROOT} .top`, `${ROOT} .radio`, `${ROOT} .heroes`];
const PLAYER_BOXES = [
  ".pl .segs",
  ".pl .phead",
  ".pl .pbody",
  ".pl .pcap",
  ".pl .prog",
  ".pl .pctl",
];
const TIME_BOXES = [...PLAYER_BOXES, ".pl .tlbox"];
// The page counts as settled when no finite animation or transition runs and the probe
// (boxes, needle, player state) stays unchanged for QUIET_FRAMES animation frames in a row.
// 18 frames are about 300 ms at 60 Hz: longer than the hand-over timer (.23 s), which starts
// without a visible change; slower frames only make the window longer.
const QUIET_FRAMES = 18;
const NEEDLE = `${ROOT} .nd`;

type Boxes = Record<string, number[] | null>;

/** Boxes in frame coordinates: the scroll offset of the inner scroll container is added back. */
async function frame(page: Page, selectors: string[]): Promise<Boxes> {
  return page.evaluate((sels) => {
    const app = document.querySelector<HTMLElement>(".radio-root .app");
    const dx = app?.scrollLeft ?? 0;
    const dy = app?.scrollTop ?? 0;
    const out: Record<string, number[] | null> = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) {
        out[s] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      const inHome = !!el.closest(".app");
      out[s] = [r.x + (inHome ? dx : 0), r.y + (inHome ? dy : 0), r.width, r.height];
    }
    return out;
  }, selectors);
}

/**
 * Waits until the page is settled (see QUIET_FRAMES): replaces fixed sleeps, so a step takes
 * as long as its animations and not a worst-case constant.
 */
async function settle(page: Page, selectors: string[], token: number): Promise<void> {
  await page.waitForFunction(
    ({ sels, needle, frames, tok }) => {
      const w = window as unknown as { __settle?: { tok: number; key: string; n: number } };
      // Animations of at most one frame (16 ms) do not count: under reduced motion the
      // progress fills get a new 1 ms width transition on every tick of the show.
      const busy = document.getAnimations().some((a) => {
        const end = Number(a.effect?.getComputedTiming().endTime ?? Infinity);
        return (a.pending || a.playState === "running") && Number.isFinite(end) && end > 16;
      });
      const pl = document.querySelector(".pl");
      const parts: unknown[] = [
        pl?.classList.contains("open") ?? null,
        pl?.getAttribute("data-mode") ?? null,
        document.querySelector<HTMLElement>(needle)?.style.transform ?? null,
      ];
      for (const s of sels) {
        const r = document.querySelector(s)?.getBoundingClientRect();
        parts.push(r ? [r.x, r.y, r.width, r.height] : null);
      }
      const key = JSON.stringify(parts);
      const st = w.__settle;
      if (busy || st === undefined || st.tok !== tok || st.key !== key) {
        w.__settle = { tok, key, n: 0 };
        return false;
      }
      st.n += 1;
      return st.n >= frames;
    },
    { sels: selectors, needle: NEEDLE, frames: QUIET_FRAMES, tok: token },
    { polling: "raf" },
  );
}

/** Left edge and width of the first content column in the body (`.cx`), null when absent. */
async function column(page: Page): Promise<number[] | null> {
  return page.evaluate(() => {
    const el = document.querySelector(".pl .pbody .cx, .pl .pbody > *");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [r.x, r.width];
  });
}

/** Top edge of the first content element (kicker or title) relative to the body, null when absent. */
async function firstTop(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const body = document.querySelector<HTMLElement>(".pl .pbody");
    const el = document.querySelector(".pl .pbody .cx > :first-child, .pl .pbody > :first-child");
    if (!body || !el) return null;
    return el.getBoundingClientRect().y - body.getBoundingClientRect().y + body.scrollTop;
  });
}

interface Run {
  scenario: Scenario;
}

function runs(): Run[] {
  const list: Run[] = [];
  for (const [width, height] of VIEWPORTS) {
    for (const theme of ["light", "dark"] as const) {
      list.push({
        scenario: {
          name: `${width}x${height} ${theme} de`,
          width,
          height,
          theme,
          lang: "de",
          withKey: false,
          reducedMotion: false,
        },
      });
    }
  }
  // Language, access key and reduced motion on a selection of viewports.
  for (const [width, height, lang, withKey, reducedMotion] of [
    [390, 844, "en", true, true],
    [1280, 800, "en", true, false],
    [390, 600, "de", true, true],
    [1920, 1080, "en", false, true],
  ] as const) {
    list.push({
      scenario: {
        name: `${width}x${height} light ${lang} key=${withKey} reduced=${reducedMotion}`,
        width,
        height,
        theme: "light",
        lang,
        withKey,
        reducedMotion,
      },
    });
  }
  return list;
}

for (const { scenario } of runs()) {
  test.describe(`layout stability ${scenario.name}`, () => {
    test.use({ viewport: { width: scenario.width, height: scenario.height } });

    test("fixed boxes stay put over all steps", async ({ page }) => {
      test.setTimeout(90_000);
      await preparePage(page, scenario);
      await expect(page.getByTestId(TID.start)).not.toHaveAttribute("aria-disabled", "true");
      const probe = [...HOME_BOXES, ...TIME_BOXES];
      let token = 0;
      await settle(page, probe, token);

      const home = await frame(page, HOME_BOXES);
      for (const [sel, box] of Object.entries(home)) expect(box, `${sel} exists`).not.toBeNull();
      const baseline: Record<string, Boxes> = {};
      let column0: number[] | null = null;
      const top0: Record<string, number> = {};

      /** Check page scroll, then the boxes of the visible layer against their baseline. */
      async function check(name: string): Promise<void> {
        // Needle sweep (520 ms), slide-in (.36 s) and hand-over (.23 s) end before measuring.
        token += 1;
        await settle(page, probe, token);
        const scroll = await pageScrollState(page);
        expect(scroll.docOverflow, `${name}: document scrolls`).toBe(0);
        expect(scroll.scrollbarWidth, `${name}: scrollbar width`).toBe(0);
        if ((await page.locator(".pl.open").count()) === 0) {
          expect(await frame(page, HOME_BOXES), `${name}: home boxes moved`).toEqual(home);
          return;
        }
        const mode = (await page.locator(".pl.open").getAttribute("data-mode")) ?? "cv";
        const got = await frame(page, mode === "time" ? TIME_BOXES : PLAYER_BOXES);
        if (mode === "time" && got[".pl .tlbox"] === null) throw new Error(`${name}: no tlbox`);
        baseline[mode] ??= got;
        expect(got, `${name}: ${mode} boxes moved`).toEqual(baseline[mode]);
        const col = await column(page);
        if (mode === "cv" && col !== null) {
          column0 ??= col;
          expect(col, `${name}: column moved`).toEqual(column0);
        }
        // Content is anchored at the top: the first element (kicker/title) never changes its y.
        const top = await firstTop(page);
        if (top !== null) {
          top0[mode] ??= top;
          expect(top, `${name}: first content element moved (y)`).toBe(top0[mode]);
        }
      }

      const click = (id: string) => async () => {
        await page.getByTestId(id).click();
      };
      const steps: [string, () => Promise<void>][] = [
        ["language", () => clickTool(page, TID.lang)],
        ["language back", () => clickTool(page, TID.lang)],
        ["theme", () => clickTool(page, TID.theme)],
        ["theme back", () => clickTool(page, TID.theme)],
        ["sound", () => clickTool(page, TID.sound)],
        ["sound back", () => clickTool(page, TID.sound)],
        ["preset exp", click(presetId("exp"))],
      ];
      for (let i = 1; i <= 5; i += 1) steps.push([`station ${i + 1}`, click(TID.playerNext)]);
      steps.push(
        ["end screen", click(TID.playerNext)],
        ["back from the end", click(TID.playerPrev)],
        ["pause toggle", click(TID.playerPlay)],
        ["pause toggle back", click(TID.playerPlay)],
        ["previous", click(TID.playerPrev)],
        ["close", click(TID.playerClose)],
        ["start the show", click(TID.start)],
        ["next in auto", click(TID.playerNext)],
        ["close auto", click(TID.playerClose)],
        ["time travel", click(TID.heroTimeline)],
        ["filter hobby", click(laneId("hobby"))],
        ["filter hobby back", click(laneId("hobby"))],
        ["filter work", click(laneId("work"))],
        ["filter work back", click(laneId("work"))],
        ["next chapter", click(TID.playerNext)],
        ["next chapter 2", click(TID.playerNext)],
        ["previous chapter", click(TID.playerPrev)],
        [
          "warp (hold next)",
          async () => {
            const box = await page.getByTestId(TID.playerNext).boundingBox();
            if (box === null) throw new Error("no next button");
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            // Hold past the warp threshold and a few warp steps (years), then release.
            await page.waitForTimeout(WARP_HOLD_MS + 8 * WARP_STEP_MS);
            await page.mouse.up();
          },
        ],
        [
          "scrub on the lanes",
          async () => {
            const lanes = page.getByRole("slider", {
              name: /Zeitreise: Folge wählen|Time travel: choose an episode/,
            });
            const box = await lanes.boundingBox();
            if (box === null) throw new Error("no lanes slider");
            await page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2);
          },
        ],
        ["close time travel", click(TID.playerClose)],
      );
      for (const [name, run] of steps) {
        await run();
        await check(name);
      }
    });
  });
}
