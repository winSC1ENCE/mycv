import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";

// Radio media, end screen and flip clock keys on /. The seed may have no media,
// so GET /api/cv/ is mocked with the radio fixture plus media on chapter 1.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

interface FixtureChapter {
  id: number;
  media: unknown[];
  [key: string]: unknown;
}
const fixture = JSON.parse(
  readFileSync(join(process.cwd(), "src/radio/fixtures/chapters.json"), "utf8"),
) as { person: Record<string, unknown>; chapters: FixtureChapter[] };

function media(id: number, role: string, kind: string, url: string | null, alt: string) {
  return { id, role, kind, url, alt_text: alt };
}

/** Mock the CV endpoint; returns a counter of calls. `broken` makes images fail. */
async function mockCv(page: Page, opts: { broken?: boolean } = {}): Promise<{ calls: number }> {
  const state = { calls: 0 };
  const dir = opts.broken ? "/mock-broken" : "/mock-media";
  const chapters = fixture.chapters.map((c) =>
    c.id === 1
      ? {
          ...c,
          media: [
            media(901, "cover", "image", `${dir}/cover.png`, "Cover image"),
            media(902, "gallery", "image", `${dir}/g1.png`, "Gallery one"),
            media(903, "gallery", "image", `${dir}/g2.png`, "Gallery two"),
            media(904, "attachment", "document", `/mock-media/cert.pdf`, "Certificate"),
            media(905, "gallery", "image", null, "Key only"),
          ],
        }
      : c,
  );
  await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
    state.calls += 1;
    await route.fulfill({
      json: {
        ...fixture.person,
        email: "mail@example.org",
        social_links: [],
        access_granted: false,
        chapters,
      },
    });
  });
  await page.route("**/mock-media/*.png", (route) =>
    route.fulfill({ body: PNG, contentType: "image/png" }),
  );
  await page.route("**/mock-broken/*.png", (route) => route.fulfill({ status: 404, body: "" }));
  return state;
}

async function openTimeline(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("radio-hero-timeline").click();
  await expect(page.getByTestId("radio-timeline")).toBeVisible();
}

async function selectFirst(page: Page): Promise<void> {
  // Chapter 1 is the first work chapter in the fixture; select it by id.
  await page.locator('.radio-axis__station[data-station-id="1"]').click();
  await expect(page.locator("#radio-timeline-detail-h")).toBeVisible();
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
  test.describe(`radio media (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("renders cover, gallery, attachment and one locked line", async ({ page }) => {
      await mockCv(page);
      await openTimeline(page);
      await selectFirst(page);
      const cover = page.locator('[data-testid="radio-media-cover"] img');
      await cover.scrollIntoViewIfNeeded();
      await expect(cover).toHaveAttribute("alt", "Cover image");
      await expect.poll(() => cover.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
      await expect(page.locator('[data-testid="radio-media-gallery"] img')).toHaveCount(2);
      await expect(
        page.locator('[data-testid="radio-media-attachments"] a[href="/mock-media/cert.pdf"]'),
      ).toBeVisible();
      await expect(page.getByTestId("radio-media-locked")).toHaveCount(1);
      // fixed aspect ratio: the cover box has its size before/after the image loads
      const box = await page.locator('[data-testid="radio-media-cover"]').boundingBox();
      expect(box!.width / box!.height).toBeCloseTo(16 / 9, 1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
    });

    test("a failing image reloads the chapters once, then shows a placeholder", async ({
      page,
    }) => {
      const state = await mockCv(page, { broken: true });
      await openTimeline(page);
      // other parts of the app may fetch the CV too: count relative to here
      const before = state.calls;
      await selectFirst(page);
      await expect(page.getByTestId("radio-media-missing")).toHaveCount(3);
      await expect(page.getByTestId("radio-media-cover")).toContainText("Image not available.");
      // exactly one reload for three failing images
      await page.waitForTimeout(300);
      expect(state.calls - before).toBe(1);
      // the panel still works
      await expect(page.locator("#radio-timeline-detail-h")).toBeVisible();
      expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(
        "mock-broken",
      );
    });

    test("end screen: contact, privacy, language hint, restart", async ({ page }) => {
      await mockCv(page);
      await openTimeline(page);
      const end = page.getByTestId("radio-end");
      await expect(end.getByRole("heading", { name: "End of the show" })).toBeVisible();
      await expect(page.getByTestId("radio-end-mail")).toHaveAttribute(
        "href",
        "mailto:mail@example.org",
      );
      await expect(page.getByTestId("radio-end-privacy")).toBeVisible();
      await expect(page.getByTestId("radio-end-language")).toBeVisible();
      await page.locator(".radio-axis__station").last().click();
      await page.getByTestId("radio-end-restart").click();
      await expect(page.locator(".radio-axis__station").first()).toBeFocused();
      await expect(page.locator(".radio-axis__station").first()).toHaveAttribute(
        "aria-current",
        "true",
      );
      await page.getByTestId("radio-lang").click();
      await expect(end.getByRole("heading", { name: "Ende der Sendung" })).toBeVisible();
    });

    test("flip clock keys: arrows step, page keys skip 5", async ({ page }) => {
      await mockCv(page);
      await openTimeline(page);
      const stations = page.locator(".radio-axis__station");
      await page.getByTestId("radio-flip-clock").focus();
      await page.keyboard.press("ArrowDown");
      await expect(stations.nth(0)).toHaveAttribute("aria-current", "true");
      await page.keyboard.press("PageDown");
      await expect(stations.nth(5)).toHaveAttribute("aria-current", "true");
      await page.keyboard.press("ArrowUp");
      await expect(stations.nth(4)).toHaveAttribute("aria-current", "true");
      await expect(page.getByTestId("radio-flip-clock")).toBeFocused();
      await expect(page.getByTestId("radio-timeline-live")).toContainText(/Selected:/);
    });

    test("holding the older button warps over several stations", async ({ page }) => {
      await mockCv(page);
      await openTimeline(page);
      const next = page.getByTestId("radio-flip-next");
      await next.hover();
      await page.mouse.down();
      await page.waitForTimeout(1200);
      await page.mouse.up();
      const index = await page
        .locator(".radio-axis__station")
        .evaluateAll((els) => els.findIndex((el) => el.getAttribute("aria-current") === "true"));
      expect(index).toBeGreaterThan(3);
      await expect(page.getByTestId("radio-timeline-live")).toContainText(/Selected:/);
    });

    for (const theme of ["light", "dark"] as const) {
      test(`has no serious accessibility violations (${theme})`, async ({ page }) => {
        await mockCv(page);
        await openTimeline(page);
        await setTheme(page, theme);
        await selectFirst(page);
        await page.locator('[data-testid="radio-media-cover"] img').scrollIntoViewIfNeeded();
        await expectA11yClean(page);
      });
    }
  });
}

test("reduced motion: holding a button does not warp", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockCv(page);
  await openTimeline(page);
  await page.getByTestId("radio-flip-next").hover();
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
  await expect(page.locator(".radio-axis__station").nth(0)).toHaveAttribute("aria-current", "true");
  await expect(page.locator('.radio-axis__station[aria-current="true"]')).toHaveCount(1);
});
