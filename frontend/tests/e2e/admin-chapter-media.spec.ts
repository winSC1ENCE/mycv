import { test, expect, type Response } from "@playwright/test";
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

test("admin attaches, reorders and removes chapter media", async ({ page }) => {
  // The auth state is in memory: log in via the redirect so we land on the chapters page.
  await page.goto("/admin/chapters");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin\/chapters/);

  // Create a chapter; media is inactive until it is saved.
  const title = `E2E Media ${Date.now()}`;
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await expect(page.locator("[data-test=media-save-first]")).toBeVisible();
  await page.locator(".form-panel input[required]").fill(title);
  await page.getByLabel("Start Year", { exact: true }).fill("2026");
  await page.getByLabel("Start Month", { exact: true }).fill("1");
  const created = page.waitForResponse(
    (r) => r.url().includes("/api/admin/chapters/") && r.request().method() === "POST",
  );
  await page.locator(".form-panel button[type='submit']").click();
  expect((await created).status()).toBe(201);
  await expect(page.locator(".form-panel")).toBeHidden();

  // Re-open it: media area is active now.
  const row = page.locator("[data-test=chapter-row]", { hasText: title });
  await row.getByRole("button", { name: "Edit" }).click();
  await expect(page.locator("[data-test=media-drop]")).toBeVisible();

  // Upload two PNGs via the file input.
  for (const name of ["one.png", "two.png"]) {
    const done = page.waitForResponse(
      (r) => /\/media\/$/.test(r.url()) && r.request().method() === "POST",
    );
    await page
      .locator("[data-test=media-input]")
      .setInputFiles({ name, mimeType: "image/png", buffer: PNG });
    expect((await done).status()).toBe(201);
  }
  const items = page.locator("[data-test=media-item]");
  await expect(items).toHaveCount(2);
  await expect(items.first().locator("img")).toBeVisible();

  // Set the second as cover, change its alt text, move it up.
  const patched = (): Promise<Response> =>
    page.waitForResponse(
      (r) => /\/media\/\d+\/$/.test(r.url()) && r.request().method() === "PATCH",
    );
  const roleSaved = patched();
  await items.nth(1).locator("[data-test=media-role]").selectOption("cover");
  await roleSaved;
  await expect(items.nth(1).locator("[data-test=media-role]")).toHaveValue("cover");
  const altSaved = patched();
  await items.nth(1).locator("[data-test=media-alt]").fill("Zweites Bild");
  await items.nth(1).locator("[data-test=media-alt]").blur();
  await altSaved;
  await items.nth(1).locator("[data-test=media-up]").click();
  await expect(items.first().locator("[data-test=media-alt]")).toHaveValue("Zweites Bild");

  // Image fit and focal point (story #120): choose "contain", click into the thumbnail.
  const fitSaved = patched();
  await items.first().locator("[data-test=media-fit]").selectOption("contain");
  expect((await fitSaved).status()).toBe(200);
  await expect(items.first().locator("[data-test=media-fit]")).toHaveValue("contain");
  const focalSaved = patched();
  await items
    .first()
    .locator("[data-test=media-focal]")
    .click({ position: { x: 16, y: 48 } });
  const focalBody = (await (await focalSaved).json()) as {
    media: { focal_x: number; focal_y: number };
  };
  expect(focalBody.media.focal_x).toBeCloseTo(0.25, 1);
  expect(focalBody.media.focal_y).toBeCloseTo(0.75, 1);
  await expect(items.first().locator("img")).toHaveCSS("object-fit", "contain");

  // Remove one (confirm dialog); the other stays.
  page.once("dialog", (d) => void d.accept());
  await items.first().locator("[data-test=media-remove]").click();
  await expect(items).toHaveCount(1);
});
