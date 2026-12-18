import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

test("admin login lands on the dashboard and the old table views are gone", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin\/dashboard/);
  await expect(page.locator("nav a[href='/admin/chapters']").first()).toBeVisible();
  for (const gone of ["experiences", "education", "projects", "timeline"]) {
    await expect(page.locator(`a[href='/admin/${gone}']`)).toHaveCount(0);
  }
});

test("/classic redirects to the radio start page", async ({ page }) => {
  await page.goto("/classic");
  await expect(page).toHaveURL(/\/$/);
});
