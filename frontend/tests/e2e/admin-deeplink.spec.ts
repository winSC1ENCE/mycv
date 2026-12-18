import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

test("admin deep link and reload keep a valid session", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);

  await page.goto("/admin/kapitel");
  await expect(page).toHaveURL(/\/admin\/kapitel$/);

  await page.reload();
  await expect(page).toHaveURL(/\/admin\/kapitel$/);
});

test("old deep link redirects to the new page and keeps the session", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);

  await page.goto("/admin/chapters");
  await expect(page).toHaveURL(/\/admin\/kapitel$/);
});

test("anonymous admin deep link redirects to login with next", async ({ page }) => {
  await page.goto("/admin/kapitel");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)admin(%2F|\/)kapitel/);
});

test("anonymous old admin link ends at login too", async ({ page }) => {
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/login\?next=/);
});
