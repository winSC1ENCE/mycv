import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { measure } from "./helpers/geometry";
import { HARNESS, ZONES, body, next, openPreset, prepare } from "./helpers/player-harness";
import { undoPhoneDeviations } from "./helpers/home-tools";
import { mockPocCv } from "./helpers/poc-data";
import { TID, presetId } from "../../src/radio/testids";

// Player overlay (strand player): geometry, dialog behaviour, hand-over, axe and
// baselines of the POC. The integration strand repeats the checks against the real home.

for (const [prefix, width, height] of [
  ["mob", 390, 844],
  ["desk", 1280, 800],
] as const) {
  test.describe(`player ${prefix}`, () => {
    test.use({ viewport: { width, height } });

    test("zones have the POC geometry", async ({ page }) => {
      await prepare(page);
      await openPreset(page);
      const g = await measure(page, ZONES);
      const x = prefix === "mob" ? 0 : (width - 1080) / 2;
      const w = prefix === "mob" ? width : 1080;
      expect(g[".pl .segs"]).toEqual([x, 0, w, 14]);
      expect(g[".pl .phead"]).toEqual([x, 14, w, 64]);
      const bodyBox = g['[data-testid="radio-player-body"]'];
      expect(bodyBox?.[1]).toBe(78);
      if (prefix === "mob") {
        // #151: compact bar below 820 px (progress 22 px, controls 64 px), no caption zone in the CV show
        expect(g[".pl .prog"]?.slice(1)).toEqual([height - 64 - 22, w, 22]);
        expect(g[".pl .pctl"]).toEqual([x, height - 64, w, 64]);
        expect(bodyBox?.[3]).toBe(height - 78 - 22 - 64);
      } else {
        expect(g[".pl .prog"]?.slice(1)).toEqual([height - 88 - 41, w, 41]);
        expect(g[".pl .pctl"]).toEqual([x, height - 88, w, 88]);
        // caption: always three lines (POC 77.73 px at 390 px width)
        expect(g[".pl .pcap"]?.[3]).toBeCloseTo(77.73, 1);
        expect(bodyBox?.[3]).toBeCloseTo(height - 78 - 77.73 - 41 - 88, 1);
      }
    });
  });
}

test.describe("dialog behaviour", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("name, inert home, focus in and back", async ({ page }) => {
    await prepare(page);
    const preset = page.getByTestId(presetId("exp"));
    await preset.click();
    await expect(page.getByRole("dialog", { name: /Radiosendung/ })).toBeVisible();
    await expect(page.locator("main.home-stub")).toHaveAttribute("inert", "");
    await page.waitForTimeout(500);
    await expect(page.getByTestId(TID.playerClose)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".pl.open")).toHaveCount(0);
    await expect(page.locator("main.home-stub")).not.toHaveAttribute("inert", /.*/);
    await expect(preset).toBeFocused();
    // closed: not reachable (hidden and inert)
    await expect(page.getByTestId(TID.player)).toHaveAttribute("aria-hidden", "true");
  });

  test("keys: arrows step, space toggles AUTO", async ({ page }) => {
    await prepare(page);
    await openPreset(page, "role");
    await expect(page.locator(".pl .msn")).toHaveText("Rolle");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".pl .msn")).toHaveText("Stack");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".pl .msn")).toHaveText("Rolle");
    await expect(page.locator(".pl .tag2")).toHaveText("MANUELL");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("Space");
    await expect(page.locator(".pl .tag2")).toHaveText("AUTO");
  });

  test("tap zones: right of 35 percent forward, left back", async ({ page }) => {
    await prepare(page);
    await openPreset(page, "stack");
    const box = await body(page).boundingBox();
    if (box === null) throw new Error("no body");
    await page.mouse.click(box.x + box.width * 0.8, box.y + 40);
    await expect(page.locator(".pl .msn")).toHaveText("Erfahrung");
    await page.waitForTimeout(500);
    await page.mouse.click(box.x + box.width * 0.2, box.y + 40);
    await expect(page.locator(".pl .msn")).toHaveText("Stack");
  });
});

test.describe("hand-over", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("manual: blur out, swap after 230 ms, no grain", async ({ page }) => {
    await prepare(page);
    await openPreset(page, "role");
    await page.getByTestId(TID.playerNext).click();
    await expect(body(page)).toHaveClass(/out/);
    await expect(page.locator(".pl .cx h2")).toHaveText("Stack");
    await expect(body(page)).not.toHaveClass(/out/);
    await expect(page.getByTestId(TID.grain)).not.toHaveClass(/on/);
  });

  test("auto: grain flash on a change", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __flash: number };
      w.__flash = 0;
    });
    await prepare(page);
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await page.getByTestId(TID.playerNext).click();
    await expect(page.getByTestId(TID.grain)).toHaveClass(/on/);
  });

  test("reduced motion: no blur, no grain", async ({ page }) => {
    await prepare(page, { reduced: true });
    await page.getByTestId(TID.start).click();
    await expect(page.locator(".pl.open")).toBeVisible();
    await page.getByTestId(TID.playerNext).click();
    await expect(page.locator(".pl .cx h2")).toHaveText("Stack");
    await expect(body(page)).not.toHaveClass(/out/);
    await expect(page.getByTestId(TID.grain)).not.toHaveClass(/on/);
  });
});

for (const theme of ["light", "dark"] as const) {
  test.describe(`axe and screenshots ${theme}`, () => {
    for (const [prefix, width, height] of [
      ["mob", 390, 844],
      ["desk", 1280, 800],
    ] as const) {
      test.describe(prefix, () => {
        test.use({ viewport: { width, height } });

        test("station 3, after next: baseline and axe", async ({ page }) => {
          // Deliberate corrections against the POC: the caption is always three lines
          // high (POC one line on the desktop), so body and caption differ there.
          const tolerance = prefix === "mob" ? 0.01 : 0.06;
          await prepare(page, { theme });
          await openPreset(page, "exp");
          // Deliberate correction (decision Nicolas 2026-12-07): content anchored at the top,
          // the POC centres it (title 19 px lower on phones). For the baselines the anchor is
          // undone; everything else is compared pixel by pixel.
          const centred = await page.addStyleTag({
            content: ".pl .pbody > .cx { margin: auto !important; }",
          });
          // #151: the compact phone bar is a deliberate deviation as well.
          if (prefix === "mob") await undoPhoneDeviations(page);
          await expect(page).toHaveScreenshot(`${prefix}-${theme}-02-player-station3-exp.png`, {
            maxDiffPixelRatio: tolerance,
          });
          const result = await new AxeBuilder({ page }).include(".pl").analyze();
          expect(result.violations).toEqual([]);
          await next(page);
          await expect(page).toHaveScreenshot(`${prefix}-${theme}-03-player-after-next.png`, {
            maxDiffPixelRatio: tolerance,
          });
          await centred.evaluate((el) => (el as Element).remove());
        });
      });
    }
  });
}

test.describe("noise frame", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("hand-over frame at 35 percent of the grain animation", async ({ page }) => {
    // Fake page clock: the swap timer (230 ms) and the loop stand still, so the frame
    // is the one of the POC: old content blurred out, new header, grain on top.
    await mockPocCv(page);
    await page.clock.install({ time: new Date("2026-06-15T10:00:00Z") });
    await page.addInitScript(() => {
      localStorage.setItem("mycv:radio-theme", "light");
      localStorage.setItem("mycv:locale", "de");
    });
    await page.goto(HARNESS);
    await expect(page.getByTestId(TID.start)).toBeVisible();
    await page.getByTestId(TID.start).click();
    await page.clock.runFor(1500); // needle sweep, then the show opens in AUTO
    await expect(page.locator(".pl.open")).toBeVisible();
    await page.clock.pauseAt(new Date("2026-06-15T10:00:04Z")); // from here on only runFor moves time
    await page.getByTestId(TID.playerNext).click();
    await expect(page.getByTestId(TID.grain)).toHaveClass(/on/);
    await page.evaluate(() => {
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = 0.35 * 550;
      }
    });
    // Playwright must not reset the paused animations.
    await expect(page).toHaveScreenshot("mob-light-07-noise-frame-35pct.png", {
      animations: "allow",
      // 1.2 percent: the POC caption has two lines here, ours is always three high.
      maxDiffPixelRatio: 0.02,
    });
  });
});
