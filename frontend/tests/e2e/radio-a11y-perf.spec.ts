import { test, expect, type Page } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";
import { clickTool } from "./helpers/home-tools";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// A11y and performance gates for the Radio start page "/".
// Thresholds (documented in docs/architecture.md, Quality gates):
//   CLS < 0.1 (Google "good"), LCP < 2.5 s (Google "good").
// Meaningful against the production build (npm run test:perf, vite preview, port 4173);
// under the default e2e config (Vite dev server) the same limits apply but are more fragile.
const CLS_MAX = 0.1;
const LCP_MAX_MS = 2500;
const THEME_KEY = "mycv:radio-theme";

const viewports = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

const fixture = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../src/radio/fixtures/chapters.json", import.meta.url)),
    "utf8",
  ),
) as { person: Record<string, unknown>; chapters: unknown[] };

// The production build has no fixture fallback, so GET /api/cv/ is answered with the
// Radio fixture and the anonymous session probe with 204. Keeps the gate deterministic and independent of a backend.
async function mockCv(page: Page): Promise<void> {
  // vite preview has no backend; without this the proxy logs ECONNREFUSED for the session probe.
  await page.route("**/api/auth/me/", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/cv/**", (route) =>
    route.fulfill({
      json: {
        ...fixture.person,
        social_links: [],
        access_granted: false,
        chapters: fixture.chapters,
      },
    }),
  );
}

async function openRadio(page: Page, theme?: "light" | "dark"): Promise<void> {
  await mockCv(page);
  if (theme) {
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [THEME_KEY, theme],
    );
  }
  await page.goto("/");
  await expect(page.getByTestId("radio-root")).toBeVisible();
}

for (const viewport of viewports) {
  test.describe(`radio a11y and perf (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const theme of ["light", "dark"] as const) {
      test(`axe is clean in ${theme} theme`, async ({ page }) => {
        await openRadio(page, theme);
        await expect(page.getByTestId("radio-root")).toHaveAttribute("data-radio-theme", theme);
        await expectA11yClean(page);
      });
    }

    for (const theme of ["light", "dark"] as const) {
      test(`axe is clean in the player and the time travel (${theme})`, async ({ page }) => {
        await openRadio(page, theme);
        await expect(page.getByTestId("radio-start")).not.toHaveAttribute("aria-disabled", "true");
        await page.getByTestId("radio-preset-exp").click();
        await expect(page.locator(".pl.open")).toBeVisible();
        await page.waitForTimeout(700);
        await expect(page.locator("main, [role=main]")).toHaveCount(1);
        await expectA11yClean(page);
        await page.keyboard.press("Escape");
        await expect(page.locator(".pl.open")).toHaveCount(0);
        await page.getByTestId("radio-hero-timeline").click();
        await expect(page.locator(".pl.open")).toBeVisible();
        await page.waitForTimeout(700);
        await expectA11yClean(page);
      });

      test(`axe is clean with the key dialog open (${theme})`, async ({ page }) => {
        await openRadio(page, theme);
        await clickTool(page, "radio-key-open");
        await expect(page.getByTestId("radio-key-dialog")).toBeVisible();
        await expectA11yClean(page);
      });
    }

    test("keyboard path: Tab to a preset, Enter, arrows, Space, Escape returns focus", async ({
      page,
    }) => {
      await openRadio(page);
      const preset = page.getByTestId("radio-preset-role");
      await expect(preset).toBeEnabled();
      await preset.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".pl.open")).toBeVisible();
      await expect(page.getByTestId("radio-player-close")).toBeFocused();
      const station = page.locator(".pl .msn");
      const first = await station.innerText();
      await page.keyboard.press("ArrowRight");
      await expect(station).not.toHaveText(first);
      await page.keyboard.press("Escape");
      await expect(page.locator(".pl.open")).toHaveCount(0);
      await expect(preset).toBeFocused();
    });

    test("200 percent zoom: nothing scrolls the page, the player stays usable", async ({
      page,
    }) => {
      // 200 % zoom of this viewport is a viewport of half the CSS size (WCAG 1.4.4, 1.4.10).
      await page.setViewportSize({ width: viewport.width / 2, height: viewport.height / 2 });
      await openRadio(page);
      await expect(page.getByTestId("radio-start")).not.toHaveAttribute("aria-disabled", "true");
      const doc = (): Promise<number> =>
        page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      expect(await doc()).toBeLessThanOrEqual(0);
      await expectA11yClean(page);
      await page.getByTestId("radio-preset-role").scrollIntoViewIfNeeded();
      await page.getByTestId("radio-preset-role").click();
      await expect(page.locator(".pl.open")).toBeVisible();
      await page.waitForTimeout(700);
      expect(await doc()).toBeLessThanOrEqual(0);
      await expect(page.getByTestId("radio-player-next")).toBeVisible();
      await expectA11yClean(page);
    });

    test("keyboard: landmarks, tab order and visible focus", async ({ page }) => {
      await openRadio(page);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("main, [role=main]")).toHaveCount(1);

      const seen: string[] = [];
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press("Tab");
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const style = getComputedStyle(el);
          const outlined = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
          const shadowed = style.boxShadow !== "none";
          const rect = el.getBoundingClientRect();
          return {
            id: el.getAttribute("data-testid") ?? el.className ?? el.tagName,
            visibleFocus: outlined || shadowed,
            inViewport: rect.bottom > 0 && rect.right > 0,
          };
        });
        // Focus left the document (wrapped to browser UI): one full pass is done.
        if (info === null) break;
        expect(info?.visibleFocus, `focus ring missing on ${info?.id}`).toBe(true);
        expect(info?.inViewport, `focused element off screen: ${info?.id}`).toBe(true);
        seen.push(String(info?.id));
      }
      // The page offers several distinct, keyboard-reachable controls.
      expect(new Set(seen).size, `tab stops: ${seen.join(", ")}`).toBeGreaterThan(3);
    });

    test("prefers-reduced-motion: no running CSS animations", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openRadio(page);
      await page.getByTestId("radio-start").click();
      const running = await page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a instanceof CSSAnimation && a.playState === "running")
          .map((a) => (a as CSSAnimation).animationName),
      );
      expect(running, `running animations: ${running.join(", ")}`).toEqual([]);
    });

    test("start loads no player chunk before the first contact", async ({ page }) => {
      const requested: string[] = [];
      page.on("request", (req) => requested.push(new URL(req.url()).pathname));
      await openRadio(page);
      await page.waitForLoadState("networkidle");
      // The audio engine is loaded at start (counted in check-bundle.mjs), the player is not.
      const lazy = /PlayerOverlay/;
      expect(requested.filter((p) => lazy.test(p))).toEqual([]);
      // the first pointer contact starts loading the player chunk
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.mouse.down();
      await page.mouse.up();
      await expect.poll(() => requested.some((p) => /PlayerOverlay/.test(p))).toBe(true);
    });

    test("layout shift and LCP within budget", async ({ page }) => {
      await mockCv(page);
      await page.addInitScript(() => {
        const w = window as unknown as { __cls: number; __lcp: number };
        w.__cls = 0;
        w.__lcp = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as {
            value: number;
            hadRecentInput: boolean;
          }[]) {
            if (!e.hadRecentInput) w.__cls += e.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((list) => {
          const last = list.getEntries().at(-1);
          if (last) w.__lcp = last.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
      });
      await page.goto("/");
      await expect(page.getByTestId("radio-root")).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);
      const { cls, lcp } = await page.evaluate(() => {
        const w = window as unknown as { __cls: number; __lcp: number };
        return { cls: w.__cls, lcp: w.__lcp };
      });
      console.log(`[perf ${viewport.name}] CLS=${cls.toFixed(4)} LCP=${lcp.toFixed(0)} ms`);
      expect(cls).toBeLessThan(CLS_MAX);
      expect(lcp).toBeGreaterThan(0);
      expect(lcp).toBeLessThan(LCP_MAX_MS);
    });
  });
}
