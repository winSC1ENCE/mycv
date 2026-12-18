import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

/** 1x1 transparent PNG, generated in the test (no fixture file). */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

test("admin uploads an image, edits its details and deletes it with undo", async ({ page }) => {
  await page.goto("/admin/medien");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin\/medien/);

  // Upload through the shared FileUpload (image goes through the crop dialog).
  const created = page.waitForResponse(
    (r) => /\/media-assets\/$/.test(r.url()) && r.request().method() === "POST",
  );
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "e2e.png", mimeType: "image/png", buffer: PNG });
  await page.locator(".crop-modal .btn--primary").click();
  expect((await created).status()).toBe(201);

  // The new file is selected (deep link) and the detail panel is open with the radio tile.
  await expect(page.getByTestId("media-detail")).toBeVisible();
  await expect(page).toHaveURL(/[?&]id=\d+/);
  await expect(page.getByTestId("media-tile")).toBeVisible();
  await expect(page.getByTestId("media-usage")).toHaveCount(0);

  // Alt text autosaves (PATCH after 700 ms of quiet).
  const altSaved = page.waitForResponse(
    (r) => /\/media-assets\/\d+\/$/.test(r.url()) && r.request().method() === "PATCH",
  );
  await page.getByTestId("media-alt").fill("E2E Alt");
  expect((await altSaved).status()).toBe(200);

  // Focal point: a click into the picker changes the tile crop and saves.
  const focalSaved = page.waitForResponse(
    (r) => /\/media-assets\/\d+\/$/.test(r.url()) && r.request().method() === "PATCH",
  );
  await page.getByTestId("focal-picker").click({ position: { x: 1, y: 1 } });
  const focalBody = (await (await focalSaved).json()) as { focal_x: number; focal_y: number };
  expect(focalBody.focal_x).toBeLessThanOrEqual(1);

  // A third-party licence needs author and source: errors show, nothing invalid is sent.
  await page.getByTestId("media-license").selectOption("cc-by-4.0");
  await expect(page.locator(".error").first()).toBeVisible();
  await page.getByTestId("media-author").fill("E2E Author");
  const creditSaved = page.waitForResponse(
    (r) => /\/media-assets\/\d+\/$/.test(r.url()) && r.request().method() === "PATCH",
  );
  await page.getByTestId("media-source").fill("https://example.org/e2e");
  const credit = (await (await creditSaved).json()) as { license: string };
  expect(credit.license).toBe("cc-by-4.0");

  // Filter "unused" finds it; search by alt text too.
  await page.getByTestId("filter-unused").click();
  await page.getByTestId("media-search").fill("E2E Alt");
  await expect(page.getByTestId("media-card")).toHaveCount(1);

  // Delete (unused, so allowed) shows the undo toast; undo brings a file back.
  const deleted = page.waitForResponse(
    (r) => /\/media-assets\/\d+\/$/.test(r.url()) && r.request().method() === "DELETE",
  );
  await page.getByTestId("media-delete").click();
  expect((await deleted).status()).toBe(204);
  await expect(page.getByTestId("media-card")).toHaveCount(0);
  const restored = page.waitForResponse(
    (r) => /\/media-assets\/$/.test(r.url()) && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /R(ü|ue)ckg(ä|ae)ngig|Undo/ }).click();
  expect((await restored).status()).toBe(201);
  await expect(page.getByTestId("media-card")).toHaveCount(1);

  // Clean up: delete the restored copy.
  await page.getByTestId("media-delete").click();
  await expect(page.getByTestId("media-card")).toHaveCount(0);
});
