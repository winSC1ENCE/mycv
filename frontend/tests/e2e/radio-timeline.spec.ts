import { test, expect, type Page } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";

// Radio time travel (Zeitreise Podcast) on /radio. Without chapters from the backend
// the dev build uses the fixture; assertions avoid fixed counts so both sources work.
async function openTimeline(page: Page): Promise<void> {
  await page.goto("/radio");
  await page.getByTestId("radio-hero-timeline").click();
  await expect(page.getByTestId("radio-timeline")).toBeVisible();
}

async function setTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  const root = page.getByTestId("radio-root");
  if ((await root.getAttribute("data-radio-theme")) !== theme) {
    await page.getByTestId("radio-theme").click();
  }
  await expect(root).toHaveAttribute("data-radio-theme", theme);
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test.describe(`radio timeline (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("hero button opens the time travel and focuses its heading", async ({ page }) => {
      await openTimeline(page);
      await expect(page.locator("#radio-timeline-h")).toBeFocused();
      await expect(page.getByTestId("radio-flip")).toBeVisible();
      await expect(page.locator(".radio-axis__station").first()).toBeVisible();
    });

    test("selecting a station shows its details and announces it", async ({ page }) => {
      await openTimeline(page);
      await page.locator(".radio-axis__station").first().click();
      await expect(page.locator("#radio-timeline-detail-h")).toBeVisible();
      await expect(page.getByTestId("radio-timeline-live")).toContainText(/Selected:/);
      await expect(page.locator(".radio-axis__station.is-selected")).toHaveCount(1);
    });

    test("filter by kind hides and restores stations", async ({ page }) => {
      await openTimeline(page);
      const before = await page.locator(".radio-axis__station").count();
      const chip = page.locator("[data-filter]").first();
      const lane = await chip.getAttribute("data-filter");
      await chip.click();
      await expect(chip).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(`.radio-axis__station[data-lane="${lane}"]`)).toHaveCount(0);
      await page.getByTestId("radio-filter-all").click();
      await expect(page.locator(".radio-axis__station")).toHaveCount(before);
    });

    test("keyboard: roving tabindex and arrow keys", async ({ page }) => {
      await openTimeline(page);
      const stations = page.locator(".radio-axis__station");
      await expect(page.locator('.radio-axis__station[tabindex="0"]')).toHaveCount(1);
      await stations.first().focus();
      await page.keyboard.press("ArrowDown");
      await expect(stations.nth(1)).toBeFocused();
      await page.keyboard.press("End");
      await expect(stations.last()).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(stations.last()).toHaveAttribute("aria-current", "true");
    });

    test("no horizontal overflow and no inner scroll container", async ({ page }) => {
      await openTimeline(page);
      await page.locator(".radio-axis__station").first().click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
      const inner = await page.evaluate(() =>
        [...document.querySelectorAll(".radio-root *")].some((el) => {
          const o = getComputedStyle(el).overflowY;
          return (o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight;
        }),
      );
      expect(inner).toBe(false);
    });

    for (const theme of ["light", "dark"] as const) {
      test(`has no serious accessibility violations (${theme})`, async ({ page }) => {
        await openTimeline(page);
        await setTheme(page, theme);
        await page.locator(".radio-axis__station").first().click();
        await expectA11yClean(page);
      });
    }
  });
}

test("reduced motion removes the flip animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openTimeline(page);
  const duration = await page
    .locator(".radio-flip__digit")
    .first()
    .evaluate((el) => getComputedStyle(el).animationDuration);
  expect(parseFloat(duration)).toBeLessThan(0.01);
});
