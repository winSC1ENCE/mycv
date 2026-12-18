import { test, expect, type Page } from "@playwright/test";
import { expectA11yClean } from "./helpers/a11y";
import { POC_KEY, pocCvBody } from "./helpers/poc-data";
import { preparePage, type Scenario } from "./helpers/radio-steps";
import { TID } from "../../src/radio/testids";

// Chapter media in the real radio (time travel stage, two fixed tiles): cover, document,
// failing image with one silent reload, no signed URL in storage, axe in both themes.
// `GET /api/cv/` is mocked (no backend, no media in the seed).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

interface Media {
  id: number;
  role: string;
  kind: string;
  url: string | null;
  alt_text: string;
  credit?: Record<string, unknown> | null;
}

const scenario = (theme: "light" | "dark", withKey: boolean): Scenario => ({
  name: `media ${theme}`,
  width: 1280,
  height: 800,
  theme,
  lang: "de",
  withKey,
  reducedMotion: false,
});

/** Mock the CV endpoint with `media` on chapter 1; returns the call counter. */
async function mockMedia(
  page: Page,
  media: (withKey: boolean) => Media[],
): Promise<{ calls: number }> {
  const state = { calls: 0 };
  await page.route(/\/api\/cv\/(\?.*)?$/, async (route) => {
    state.calls += 1;
    const withKey = new URL(route.request().url()).searchParams.get("key") === POC_KEY;
    const body = pocCvBody(withKey) as { chapters: { id: number; media: Media[] }[] };
    const first = body.chapters.find((c) => c.id === 1);
    if (first !== undefined) first.media = media(withKey);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.route("**/media-e2e/ok/*", (route) =>
    route.fulfill({ body: PNG, contentType: "image/png" }),
  );
  await page.route("**/media-e2e/broken/*", (route) => route.fulfill({ status: 404, body: "" }));
  return state;
}

/** Prepare the page, then replace the CV mock with one that carries media, and reload. */
async function load(
  page: Page,
  s: Scenario,
  media: (withKey: boolean) => Media[],
): Promise<{ calls: number }> {
  await preparePage(page, s);
  const state = await mockMedia(page, media);
  await page.reload();
  return state;
}

async function openTime(page: Page): Promise<void> {
  await expect(page.getByTestId(TID.heroTimeline)).not.toHaveAttribute("aria-disabled", "true");
  await page.getByTestId(TID.heroTimeline).click();
  await expect(page.locator(".pl.open")).toBeVisible();
  await page.waitForTimeout(700);
}

test.describe("radio media", () => {
  test("cover and document tiles with key", async ({ page }) => {
    await load(page, scenario("light", true), (withKey) => [
      { id: 1, role: "cover", kind: "image", url: "/media-e2e/ok/cover.png", alt_text: "Cover" },
      {
        id: 2,
        role: "attachment",
        kind: "document",
        url: withKey ? "/media-e2e/ok/doc.pdf" : null,
        alt_text: "Zeugnis",
      },
    ]);
    await openTime(page);
    const cover = page.getByTestId("radio-media-img-1");
    await expect(cover).toHaveAttribute("alt", "Cover");
    await expect.poll(() => cover.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
    await expect(page.getByTestId("radio-media-link-2")).toHaveAttribute(
      "href",
      "/media-e2e/ok/doc.pdf",
    );
    await expect(page.getByTestId("radio-media-link-2")).toHaveAttribute("rel", /noopener/);
    // two tiles of fixed ratio exist in every state
    expect(await page.locator(".pl .media .md").count()).toBe(2);
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(stored).not.toContain("media-e2e");
  });

  for (const theme of ["light", "dark"] as const) {
    test(`credit of a third-party cover at the tile and in the large view, ${theme} (#153)`, async ({
      page,
    }) => {
      await load(page, scenario(theme, false), () => [
        {
          id: 1,
          role: "cover",
          kind: "image",
          url: "/media-e2e/ok/born.png",
          alt_text: "Dorf",
          credit: {
            author: "Roland zh",
            source_url: "https://commons.wikimedia.org/wiki/File:X.jpg",
            license: "cc-by-sa-3.0",
            license_label: "CC BY-SA 3.0",
            license_url: "https://creativecommons.org/licenses/by-sa/3.0/",
            modified: true,
          },
        },
      ]);
      await openTime(page);
      const line = page.getByTestId("radio-media-credit-1");
      // the tile only shows a small © badge; tapping it reveals the credit line
      await page.mouse.move(0, 0);
      await expect(line).toBeHidden();
      const badge = page.getByTestId("radio-media-credit-btn-1");
      await badge.click();
      await expect(line).toBeVisible();
      // a second tap closes it again (the badge keeps focus, but only keyboard focus opens it)
      await badge.click();
      await page.mouse.move(0, 0);
      await expect(line).toBeHidden();
      await badge.click();
      await expect(line).toBeVisible();
      await expect(line).toHaveText(/Bild: Roland zh, CC BY-SA 3.0 \(bearbeitet\)/);
      await expect(line.getByRole("link", { name: "CC BY-SA 3.0" })).toHaveAttribute(
        "href",
        "https://creativecommons.org/licenses/by-sa/3.0/",
      );
      // the link does not step the player (only chapter 1 has this cover)
      await line.getByRole("link", { name: "Roland zh" }).click({ modifiers: ["ControlOrMeta"] });
      await page.waitForTimeout(400);
      await expect(page.getByTestId("radio-media-img-1")).toHaveAttribute("alt", "Dorf");
      await expectA11yClean(page);
      await page.getByTestId("radio-media-zoom-open-1").click();
      await expect(page.getByTestId("radio-media-credit-zoom")).toContainText("Roland zh");
    });
  }

  test("without key only the cover is shown (gallery without URL)", async ({ page }) => {
    await load(page, scenario("light", false), (withKey) => [
      { id: 1, role: "cover", kind: "image", url: "/media-e2e/ok/cover.png", alt_text: "Cover" },
      {
        id: 2,
        role: "gallery",
        kind: "image",
        url: withKey ? "/media-e2e/ok/g.png" : null,
        alt_text: "G",
      },
    ]);
    await openTime(page);
    await expect(page.getByTestId("radio-media-img-1")).toBeVisible();
    await expect(page.getByTestId("radio-media-img-2")).toHaveCount(0);
    await expect(page.locator(".pl .media .md")).toHaveCount(2);
  });

  test("gallery: browse in tile 2, large view with keys, swipe and Escape (#140)", async ({
    page,
  }) => {
    await load(page, scenario("light", false), () => [
      { id: 1, role: "cover", kind: "image", url: "/media-e2e/ok/cover.png", alt_text: "Cover" },
      { id: 2, role: "gallery", kind: "image", url: "/media-e2e/ok/g1.png", alt_text: "G1" },
      { id: 3, role: "gallery", kind: "image", url: "/media-e2e/ok/g2.png", alt_text: "G2" },
    ]);
    await openTime(page);
    const cap = page.locator(".pl .fl .cap");
    const before = await cap.textContent();
    await expect(page.getByTestId("radio-media-img-2")).toHaveAttribute("alt", "G1");
    await page.getByTestId("radio-media-gallery-next").click();
    await expect(page.getByTestId("radio-media-img-2")).toHaveAttribute("alt", "G2");
    await expect(page.getByTestId("radio-media-gallery-count")).toHaveText("2/2");
    await page.getByTestId("radio-media-zoom-open-1").click();
    const zoom = page.getByTestId("radio-media-zoom");
    await expect(zoom).toBeVisible();
    await expect(page.getByTestId("radio-media-zoom-img")).toHaveAttribute("alt", "Cover");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("radio-media-zoom-img")).toHaveAttribute("alt", "G1");
    await page.getByTestId("radio-media-zoom-prev").click();
    await expect(page.getByTestId("radio-media-zoom-img")).toHaveAttribute("alt", "Cover");
    await expectA11yClean(page);
    await page.keyboard.press("Escape");
    await expect(zoom).toHaveCount(0);
    // the show stayed on the same episode and is still open
    await expect(page.locator(".pl.open")).toBeVisible();
    await expect(cap).toHaveText(before ?? "");
  });

  test("a failing image reloads the chapters once and keeps the frame", async ({ page }) => {
    const state = await load(page, scenario("light", true), () => [
      { id: 1, role: "cover", kind: "image", url: "/media-e2e/broken/c.png", alt_text: "x" },
      { id: 2, role: "gallery", kind: "image", url: "/media-e2e/broken/g.png", alt_text: "y" },
    ]);
    await expect(page.getByTestId(TID.heroTimeline)).not.toHaveAttribute("aria-disabled", "true");
    const before = state.calls;
    await openTime(page);
    await expect(page.getByTestId("radio-media-missing").first()).toBeVisible();
    const box = await page.locator(".pl .media").boundingBox();
    await page.waitForTimeout(500);
    // one reload for any number of failing images, the frame does not move
    expect(state.calls - before).toBe(1);
    expect(await page.locator(".pl .media").boundingBox()).toEqual(box);
    await expect(page.getByTestId(TID.player)).toBeVisible();
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(stored).not.toContain("media-e2e");
  });

  const lockedDoc = (withKey: boolean): Media[] => [
    { id: 1, role: "cover", kind: "image", url: "/media-e2e/ok/cover.png", alt_text: "Cover" },
    {
      id: 2,
      role: "attachment",
      kind: "document",
      url: withKey ? "/media-e2e/ok/doc.pdf" : null,
      alt_text: "Zeugnis",
    },
  ];

  test("locked document tile opens the key dialog and tunes in after unlocking", async ({
    page,
  }) => {
    await load(page, scenario("light", false), lockedDoc);
    await openTime(page);
    const locked = page.getByTestId("radio-media-locked-2");
    await expect(locked).toBeVisible();
    await expect(locked).toContainText("Mit Schluessel sichtbar");
    await expect(page.getByTestId("radio-media-link-2")).toHaveCount(0);
    const box = await page.locator(".pl .media").boundingBox();
    // Enter on the focused tile opens the existing dialog
    await locked.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId(TID.keyDialog)).toBeVisible();
    await page.fill("#radio-key-input", POC_KEY);
    await page.keyboard.press("Enter");
    const link = page.getByTestId("radio-media-link-2");
    await expect(link).toBeVisible();
    await expect(link).toHaveClass(/tuning/);
    await expect(page.getByTestId("radio-media-locked-2")).toHaveCount(0);
    await expect(link).not.toHaveClass(/tuning/);
    // fixed frame: nothing moved
    expect(await page.locator(".pl .media").boundingBox()).toEqual(box);
  });

  test("tuning in is not animated under reduced motion", async ({ page }) => {
    await load(page, { ...scenario("light", false), reducedMotion: true }, lockedDoc);
    await openTime(page);
    await page.getByTestId("radio-media-locked-2").click();
    await page.fill("#radio-key-input", POC_KEY);
    await page.keyboard.press("Enter");
    const link = page.getByTestId("radio-media-link-2");
    await expect(link).toBeVisible();
    await expect(link).not.toHaveClass(/tuning/);
  });

  test("shows the PDF preview with key and the focal point of an image", async ({ page }) => {
    await load(page, scenario("light", true), () => [
      {
        id: 1,
        role: "cover",
        kind: "image",
        url: "/media-e2e/ok/cover.png",
        alt_text: "Cover",
        fit: "contain",
        focal_x: 0.2,
        focal_y: 0.8,
      } as Media,
      {
        id: 2,
        role: "attachment",
        kind: "document",
        url: "/media-e2e/ok/doc.pdf",
        preview_url: "/media-e2e/ok/preview.png",
        alt_text: "Zeugnis",
      } as Media,
    ]);
    await openTime(page);
    await expect(page.getByTestId("radio-media-preview-2")).toBeVisible();
    await expect
      .poll(() =>
        page
          .getByTestId("radio-media-preview-2")
          .evaluate((el: HTMLImageElement) => el.naturalWidth),
      )
      .toBe(1);
    const cover = page.getByTestId("radio-media-img-1");
    await expect(cover).toHaveClass(/fit-contain/);
    await expect(cover).toHaveCSS("object-fit", "contain");
    await expect(cover).toHaveCSS("object-position", /20%|\d+(\.\d+)?px/);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`has no serious accessibility violations (${theme})`, async ({ page }) => {
      await load(page, scenario(theme, true), () => [
        { id: 1, role: "cover", kind: "image", url: "/media-e2e/ok/cover.png", alt_text: "Cover" },
        {
          id: 2,
          role: "attachment",
          kind: "document",
          url: "/media-e2e/ok/d.pdf",
          alt_text: "Doc",
        },
      ]);
      await openTime(page);
      await expectA11yClean(page);
    });

    test(`locked tile has no serious accessibility violations (${theme})`, async ({ page }) => {
      await load(page, scenario(theme, false), lockedDoc);
      await openTime(page);
      await expect(page.getByTestId("radio-media-locked-2")).toBeVisible();
      await expectA11yClean(page);
    });
  }
});
