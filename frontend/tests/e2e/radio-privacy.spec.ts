import { test, expect } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";

// Privacy page in the radio look: /datenschutz (route "privacy").
const THEME_KEY = "mycv:radio-theme";
const LOCALE_KEY = "mycv:locale";

async function open(page: import("@playwright/test").Page, locale: "de" | "en", theme = "light") {
  await page.addInitScript(
    ([lk, l, tk, t]) => {
      window.localStorage.setItem(lk, l);
      window.localStorage.setItem(tk, t);
    },
    [LOCALE_KEY, locale, THEME_KEY, theme],
  );
  await page.route("**/api/cv/**", (route) =>
    route.fulfill({
      json: {
        full_name: "Test Person",
        location: "Bern",
        public_email: "hi@example.ch",
        imprint: "Imprint text",
        imprint_de: "Impressum Text",
        social_links: [],
        chapters: [],
      },
    }),
  );
  // Sections of the admin (#176): the e2e keeps the nine default blocks via the API payload.
  await page.route("**/api/privacy-sections/", (route) =>
    route.fulfill({
      json: [
        {
          key: "overview",
          title: "In short",
          title_de: "Kurzfassung",
          body: "No cookies.",
          body_de: "Keine Cookies.",
        },
        {
          key: "hosting",
          title: "Hosting",
          title_de: "Hosting",
          body: "Hetzner Online GmbH",
          body_de: "Hetzner Online GmbH",
        },
        {
          key: "credits",
          title: "Image credits",
          title_de: "Bildnachweise",
          body: "",
          body_de: "",
        },
      ],
    }),
  );
  await page.route("**/api/media-credits/", (route) =>
    route.fulfill({
      json: [
        {
          chapters: [{ title: "Born", title_de: "Geboren" }],
          credit: {
            author: "Roland zh",
            source_url: "https://commons.wikimedia.org/wiki/File:X.jpg",
            license: "cc-by-sa-3.0",
            license_label: "CC BY-SA 3.0",
            license_url: "https://creativecommons.org/licenses/by-sa/3.0/",
            modified: false,
          },
        },
      ],
    }),
  );
  await page.goto("/datenschutz");
  await expect(page.getByTestId("radio-privacy")).toBeVisible();
}

test.describe("radio privacy page", () => {
  test("renders in German", async ({ page }) => {
    await open(page, "de");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Datenschutz");
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(4);
    // #153: image credits with links to source and licence
    const credits = page.getByTestId("radio-privacy-credits");
    await expect(credits).toContainText("Geboren");
    await expect(credits.getByRole("link", { name: "Roland zh" })).toHaveAttribute(
      "href",
      "https://commons.wikimedia.org/wiki/File:X.jpg",
    );
    await expect(page.getByText("Hetzner Online GmbH")).toBeVisible();
    // #161: no draft notice, imprint with person data and the German text
    await expect(page.getByText("Entwurf")).toHaveCount(0);
    const imprint = page.getByTestId("radio-privacy-imprint");
    await expect(imprint).toContainText("Test Person");
    await expect(imprint).toContainText("Bern");
    await expect(imprint).toContainText("Impressum Text");
    await expect(imprint.getByRole("link", { name: "hi@example.ch" })).toHaveAttribute(
      "href",
      "mailto:hi@example.ch",
    );
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });

  test("renders in English and switches language", async ({ page }) => {
    await open(page, "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");
    await page.getByTestId("radio-lang").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Datenschutz");
  });

  test("toggles the theme and keeps it", async ({ page }) => {
    await open(page, "en");
    const root = page.getByTestId("radio-privacy");
    await expect(root).toHaveAttribute("data-radio-theme", "light");
    await page.getByTestId("radio-theme").click();
    await expect(root).toHaveAttribute("data-radio-theme", "dark");
    expect(await page.evaluate((k) => window.localStorage.getItem(k), THEME_KEY)).toBe("dark");
  });

  test("back link leads to the radio home", async ({ page }) => {
    await open(page, "en");
    await page.getByTestId("radio-privacy-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("radio-root")).toBeVisible();
  });

  for (const theme of ["light", "dark"]) {
    for (const locale of ["de", "en"] as const) {
      test(`axe is clean (${theme}, ${locale})`, async ({ page }) => {
        await open(page, locale, theme);
        await expectA11yClean(page);
      });
    }
  }

  test("no document scrollbar and no layout jump on language or theme change", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await open(page, "de");
    const metrics = () =>
      page.evaluate(() => ({
        docScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
        bodyW: document.documentElement.clientWidth,
        top: document.querySelector(".pv-top")?.getBoundingClientRect().toJSON(),
      }));
    const before = await metrics();
    expect(before.docScroll).toBe(0);
    await page.getByTestId("radio-lang").click();
    await page.getByTestId("radio-theme").click();
    const after = await metrics();
    expect(after.docScroll).toBe(0);
    expect(after.bodyW).toBe(before.bodyW);
    expect(after.top).toEqual(before.top);
  });
});
