import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

const PAGES = [
  "/admin/kapitel",
  "/admin/stack",
  "/admin/person",
  "/admin/design",
  "/admin/bewerbungen",
  "/admin/medien",
  "/admin/rechtliches",
  "/admin/zugangslinks",
];

const OLD_PATHS: Array<[string, RegExp]> = [
  ["/admin/dashboard", /\/admin$/],
  ["/admin/skills", /\/admin\/stack$/],
  ["/admin/technologies", /\/admin\/stack$/],
  ["/admin/certificates", /\/admin\/kapitel$/],
  ["/admin/social-links", /\/admin\/person$/],
  ["/admin/access-keys", /\/admin\/zugangslinks$/],
  ["/admin/readmes", /\/admin\/bewerbungen$/],
  ["/admin/letters", /\/admin\/bewerbungen$/],
  ["/admin/chapters", /\/admin\/kapitel$/],
];

async function login(page: Page): Promise<void> {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin$/);
}

test("admin login lands on the overview with the new navigation", async ({ page }) => {
  await login(page);
  await expect(page.locator("#admin-side")).toBeVisible();
  for (const path of PAGES) {
    await expect(page.locator(`nav a[href='${path}']`).first()).toBeVisible();
  }
  for (const gone of ["experiences", "education", "projects", "timeline"]) {
    await expect(page.locator(`a[href='/admin/${gone}']`)).toHaveCount(0);
  }
  await expect(page.locator("[data-testid='open-points']")).toBeVisible();
  await expect(page.locator("[data-testid='counts']")).toBeVisible();
});

test("every new admin page opens from the navigation", async ({ page }) => {
  await login(page);
  for (const path of PAGES) {
    await page.locator(`nav a[href='${path}']`).first().click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator("h1").first()).toBeVisible();
  }
  await page.locator("nav a[href='/admin']").first().click();
  await expect(page).toHaveURL(/\/admin$/);
});

test("old admin paths redirect to the new pages", async ({ page }) => {
  await login(page);
  for (const [from, to] of OLD_PATHS) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  }
});

test.describe("mobile menu", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("opens the drawer, navigates and closes it", async ({ page }) => {
    await login(page);
    await page.getByRole("button", { name: /Menü öffnen|Open menu/ }).click();
    await expect(page.locator("#admin-side")).toHaveClass(/open/);
    await page.locator("#admin-side a[href='/admin/stack']").click();
    await expect(page).toHaveURL(/\/admin\/stack$/);
    await expect(page.locator("#admin-side")).not.toHaveClass(/open/);
  });
});

test("/classic redirects to the radio start page", async ({ page }) => {
  await page.goto("/classic");
  await expect(page).toHaveURL(/\/$/);
});
