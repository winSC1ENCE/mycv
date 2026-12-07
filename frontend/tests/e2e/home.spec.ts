import { test, expect } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";

test("home page renders hero with seeded person name", async ({ page }) => {
  await page.goto("/classic");
  await expect(page.locator(".hero__title")).toContainText("Nicolas Mischler");
});

test("home page sets dynamic <title>", async ({ page }) => {
  await page.goto("/classic");
  await expect(page).toHaveTitle(/Nicolas Mischler.*CV/i);
});

test("home page emits Person JSON-LD", async ({ page }) => {
  await page.goto("/classic");
  const jsonLd = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(jsonLd, "JSON-LD script must be present").toBeTruthy();
  const data = JSON.parse(jsonLd ?? "{}");
  expect(data["@type"]).toBe("Person");
  expect(data.name).toBe("Nicolas Mischler");
  expect(Array.isArray(data.sameAs)).toBe(true);
});

test("timeline shows entries and expands details on click", async ({ page }) => {
  await page.goto("/classic");
  await page.waitForSelector(".timeline--alt");
  // Wait for any scroll-triggered animations to settle.
  await page.waitForTimeout(500);

  // The seed has at least: Data Engineer (METAS), Apprentice, EFZ education, Cambridge cert.
  const firstToggle = page.locator(".timeline__card-toggle").first();
  await expect(firstToggle).toHaveAttribute("aria-expanded", "false");
  await firstToggle.click();
  await expect(firstToggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".timeline__detail").first()).toBeVisible();

  // Clicking again collapses the same row.
  await firstToggle.click();
  await expect(firstToggle).toHaveAttribute("aria-expanded", "false");
});

test("home page passes axe in normal theme", async ({ page }) => {
  await page.goto("/classic");
  await page.waitForSelector(".hero__title");
  // GSAP timeline animation (~1.5s total) animates opacity from 0 → 1.
  // Wait for it to settle before running axe so colors are reported at full opacity.
  await page.waitForTimeout(1500);
  await expectA11yClean(page);
});

test("home page passes axe in dog theme", async ({ page }) => {
  await page.goto("/classic");
  await page.waitForSelector(".hero__title");
  await page.getByRole("button", { name: /Toggle theme|Theme wechseln/i }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dog");
  await page.waitForTimeout(1500);
  await expectA11yClean(page);
});

test("dog mode timeline nodes get a random dog icon via inline --node-icon", async ({ page }) => {
  await page.goto("/classic");
  await page.getByRole("button", { name: /Toggle theme|Theme wechseln/i }).click();
  await page.waitForSelector(".timeline--alt");
  const styleAttr = await page.locator(".timeline__node").first().getAttribute("style");
  expect(styleAttr, "node must carry the --node-icon inline style").toMatch(
    /--node-icon:\s*url\(['"]?\/icons\/dog\/[^)]+\.png['"]?\)/,
  );
});
