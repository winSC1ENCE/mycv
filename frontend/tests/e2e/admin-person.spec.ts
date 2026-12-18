import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

test("admin edits the person with autosave and manages links with undo", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
  await page.goto("/admin/person");

  // A text field is saved on its own after a short pause.
  const phone = page.locator("#p-phone");
  await expect(phone).toBeVisible();
  const patched = page.waitForResponse(
    (r) => /\/api\/cv\/[^/]+\/$/.test(r.url()) && r.request().method() === "PATCH",
  );
  await phone.fill(`+41 79 ${String(Date.now()).slice(-7)}`);
  expect((await patched).status()).toBe(200);

  // A new link is created once its address is valid, then deleted with undo.
  const created = page.waitForResponse(
    (r) => r.url().includes("/api/social-links/") && r.request().method() === "POST",
  );
  await page.getByTestId("link-add").click();
  await page
    .locator("[data-testid^='link-row-']")
    .last()
    .locator("input[type=url]")
    .fill(`https://example.org/e2e-${Date.now()}`);
  const resp = await created;
  expect(resp.status()).toBe(201);
  const link = (await resp.json()) as { id: number };
  const row = page.locator("[data-testid^='link-row-']").last();
  await row.getByRole("button", { name: /^(Delete|L.schen)|l.schen$|^Delete/i }).click();
  await expect(page.getByRole("button", { name: /R.ckg.ngig|Undo/i })).toBeVisible();
  await page.getByRole("button", { name: /R.ckg.ngig|Undo/i }).click();
  await expect(page.locator("[data-testid^='link-row-']").last()).toBeVisible();

  // Clean up the link again (the undo created a new one).
  await page.locator("[data-testid^='link-row-']").last().locator("button.del").click();
  expect(link.id).toBeGreaterThan(0);
});
