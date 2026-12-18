import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

test("admin can flag a technology for the radio stack", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
  await page.goto("/admin/technologies");

  const name = `E2E Tech ${Date.now()}`;
  await page.getByRole("button", { name: /Add$/ }).click();
  await page.locator(".form-panel input").first().fill(name);
  const box = page.getByTestId("tech-show-in-radio");
  await expect(box).not.toBeChecked();
  await box.check();
  const posted = page.waitForResponse(
    (r) => r.url().includes("/api/technologies/") && r.request().method() === "POST",
  );
  await page.locator(".form-panel button[type='submit']").click();
  const resp = await posted;
  expect(resp.status()).toBe(201);
  expect(((await resp.json()) as { show_in_radio: boolean }).show_in_radio).toBe(true);
  await expect(
    page.locator(".tech-row", { hasText: name }).locator(".tech-row__radio"),
  ).toBeVisible();
});
