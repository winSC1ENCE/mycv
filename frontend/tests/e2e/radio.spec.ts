import { test, expect } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";

// Radio start page at / (mode Manuell, no audio). Without a backend that
// delivers `chapters`, the dev build falls back to the fixture, so the page is testable.
// Run once with the default Desktop viewport and once with a mobile viewport.
for (const viewport of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test.describe(`radio (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("shows title, person and stations", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveTitle("CV Radio bynico.ch");
      await expect(page.getByTestId("radio-root")).toBeVisible();
      await expect(page.locator("h1")).not.toBeEmpty();
      await expect(page.locator(".radio-station").first()).toBeVisible();
    });

    test("start broadcast, announce station, step and stop", async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("radio-start").click();
      await expect(page.locator(".radio-display [aria-live]")).toContainText(/Station 1/);
      await expect(page.locator(".radio-panel")).toBeVisible();
      await page.getByTestId("radio-next").click();
      await expect(page.locator(".radio-display [aria-live]")).toContainText(/Station 2/);
      await page.getByTestId("radio-stop").click();
      await expect(page.locator(".radio-panel")).toHaveCount(0);
    });

    test("keyboard: arrow keys change the station", async ({ page }) => {
      await page.goto("/");
      await page.locator(".radio-station").first().focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      await expect(page.locator(".radio-station.is-current")).toHaveAttribute(
        "data-lane",
        "education",
      );
    });

    test("language and theme toggles", async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("radio-lang").click();
      await expect(page.getByTestId("radio-start")).toHaveText("Sendung starten");
      const root = page.getByTestId("radio-root");
      const before = await root.getAttribute("data-radio-theme");
      await page.getByTestId("radio-theme").click();
      await expect(root).not.toHaveAttribute("data-radio-theme", before ?? "");
      expect(await page.locator("html").getAttribute("data-theme")).not.toBe("dark");
    });

    test("key dialog opens, traps focus and closes with Escape", async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("radio-key-open").click();
      const dialog = page.getByTestId("radio-key-dialog");
      await expect(dialog).toBeVisible();
      await expect(page.locator("#radio-key-input")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    });

    test("no horizontal overflow and no inner scroll container", async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("radio-start").click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      const inner = await page.evaluate(() =>
        [...document.querySelectorAll(".radio-root *")].some((el) => {
          const o = getComputedStyle(el).overflowY;
          return (o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight;
        }),
      );
      expect(inner).toBe(false);
    });

    test("has no serious accessibility violations (light)", async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("radio-start").click();
      await expectA11yClean(page);
    });

    test("has no serious accessibility violations (dark)", async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("radio-theme").click();
      await expect(page.getByTestId("radio-root")).toHaveAttribute("data-radio-theme", "dark");
      await page.getByTestId("radio-start").click();
      await expectA11yClean(page);
    });

    test("footer shows privacy and classic links, even on mobile", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByTestId("radio-privacy")).toBeVisible();
      await expect(page.getByTestId("radio-classic")).toBeVisible();
      await page.getByTestId("radio-privacy").click();
      await expect(page).toHaveURL(/\/datenschutz$/);
    });

    test("html lang follows the radio language", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await page.getByTestId("radio-lang").click();
      await expect(page.locator("html")).toHaveAttribute("lang", "de");
    });
  });
}

test("/radio redirects to /, site chrome is hidden", async ({ page }) => {
  await page.goto("/radio");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("radio-root")).toBeVisible();
  await expect(page.locator("#app > .header")).toHaveCount(0);
  await expect(page.locator("#app > .footer")).toHaveCount(0);
});

test("/classic keeps the old start page with header and footer", async ({ page }) => {
  await page.goto("/classic");
  await expect(page.locator(".hero__title")).toBeVisible();
  await expect(page.locator("#app > .header")).toBeVisible();
  await expect(page.locator("#app > .footer")).toBeVisible();
});

test("an invalid access key shows a dismissible notice", async ({ page }) => {
  await page.goto("/?key=invalid-test-key");
  const notice = page.getByTestId("radio-key-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute("role", "status");
  await page.getByTestId("radio-key-notice-close").click();
  await expect(notice).toBeHidden();
});
