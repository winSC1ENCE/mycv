import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

test("admin adds a technology, flags it for the radio and deletes it with undo", async ({
  page,
}) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
  await page.goto("/admin/stack");

  // Search field text becomes the name of the new technology.
  const name = `E2E Tech ${Date.now()}`;
  await page.getByTestId("stack-search").fill(name);
  const posted = page.waitForResponse(
    (r) => r.url().includes("/api/technologies/") && r.request().method() === "POST",
  );
  await page.getByTestId("stack-add").click();
  const resp = await posted;
  expect(resp.status()).toBe(201);
  const created = (await resp.json()) as { id: number; show_in_radio: boolean };
  const row = page.getByTestId(`tech-row-${created.id}`);
  await expect(row).toBeVisible();

  // The switch is on after adding; turn it off, the change is autosaved.
  const toggle = row.getByRole("switch");
  await expect(toggle).toBeChecked();
  const patched = page.waitForResponse(
    (r) => r.url().includes(`/api/technologies/${created.id}/`) && r.request().method() === "PATCH",
  );
  await toggle.uncheck();
  expect((await patched).status()).toBe(200);
  expect(((await (await patched).json()) as { show_in_radio: boolean }).show_in_radio).toBe(false);

  // Delete without dialog, undo brings it back.
  const deleted = page.waitForResponse(
    (r) =>
      r.url().includes(`/api/technologies/${created.id}/`) && r.request().method() === "DELETE",
  );
  await row.getByTestId("tech-delete").click();
  expect((await deleted).status()).toBe(204);
  await expect(page.getByText(`"${name}"`).first()).toBeVisible();
  const restored = page.waitForResponse(
    (r) => r.url().includes("/api/technologies/") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Rückgängig|Undo/ }).click();
  expect((await restored).status()).toBe(201);
  // The search still filters by the name: the restored copy is the only row.
  await page.getByTestId("stack-search").fill(name);
  const copy = page.locator(".stack-row");
  await expect(copy).toHaveCount(1);
  await expect(copy.getByTestId("tech-name")).toHaveValue(name);

  // Clean up the restored copy.
  await copy.getByTestId("tech-delete").click();
  await expect(copy).toHaveCount(0);
});
