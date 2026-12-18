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
  // The auth state is in memory: log in first, then open the new-chapter page.
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);

  // A new chapter is created by autosave; media is inactive until it exists.
  const title = `E2E Media ${Date.now()}`;
  await page.goto("/admin/kapitel/neu");
  await expect(page.locator("[data-testid=media-save-first]")).toBeVisible();
  await page.locator("input[lang='en']").first().fill(title);
  const created = page.waitForResponse(
    (r) => /\/api\/admin\/chapters\/$/.test(r.url()) && r.request().method() === "POST",
  );
  await page.locator("input[aria-label$='Year']").first().fill("2026");
  await page.locator("input[aria-label$='Month']").first().fill("1");
  const resp = await created;
  expect(resp.status()).toBe(201);
  const chapterId = ((await resp.json()) as { id: number }).id;
  await expect(page.locator("[data-testid=media-drop]")).toBeVisible();

  // Upload two PNGs via the file input.
  for (const name of ["one.png", "two.png"]) {
    const done = page.waitForResponse(
      (r) => /\/media\/$/.test(r.url()) && r.request().method() === "POST",
    );
    await page
      .locator("[data-testid=media-input]")
      .setInputFiles({ name, mimeType: "image/png", buffer: PNG });
    expect((await done).status()).toBe(201);
  }
  const items = page.locator("[data-testid=media-item]");
  await expect(items).toHaveCount(2);
  await expect(items.first().locator("img")).toBeVisible();

  // No alt text, licence or focal point editing here (E5): a link to the media library instead.
  await expect(page.locator("[data-testid=media-alt]")).toHaveCount(0);
  await expect(page.locator("[data-testid=media-credit]")).toHaveCount(0);
  await expect(items.first().locator("[data-testid=media-edit-link]")).toHaveAttribute(
    "href",
    /\/admin\/medien\?id=\d+/,
  );

  const patched = (): Promise<Response> =>
    page.waitForResponse(
      (r) => /\/media\/\d+\/$/.test(r.url()) && r.request().method() === "PATCH",
    );
  // Role, fit and the key flag are still set here.
  const roleSaved = patched();
  await items.nth(1).locator("[data-testid=media-role]").selectOption("cover");
  await roleSaved;
  await expect(items.nth(1).locator("[data-testid=media-role]")).toHaveValue("cover");
  const fitSaved = patched();
  await items.first().locator("[data-testid=media-fit]").selectOption("contain");
  expect((await fitSaved).status()).toBe(200);
  await expect(items.first().locator("[data-testid=media-fit]")).toHaveValue("contain");
  const keySaved = patched();
  await items.first().locator("label.switch").click();
  expect((await keySaved).status()).toBe(200);

  // Reorder by keyboard (Alt + arrow down on the handle).
  const reorderSaved = patched();
  await items.first().locator(".drag-handle").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await reorderSaved;

  // Remove one without a dialog; the other stays, undo brings it back.
  await items.first().locator("[data-testid=media-remove]").click();
  await expect(items).toHaveCount(1);
  const relinked = page.waitForResponse(
    (r) => /\/media\/$/.test(r.url()) && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Rueckgaengig|Rückgängig|Undo/ }).click();
  expect((await relinked).status()).toBe(201);
  await expect(items).toHaveCount(2);

  // Tidy up: deleting the chapter unlinks the media first.
  const del = page.waitForResponse(
    (r) => /\/api\/admin\/chapters\/\d+\/$/.test(r.url()) && r.request().method() === "DELETE",
  );
  await page.locator("[data-testid=chapter-delete]").click();
  expect((await del).status()).toBe(204);
  expect(chapterId).toBeGreaterThan(0);
});
