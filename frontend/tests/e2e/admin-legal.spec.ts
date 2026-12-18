import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

async function login(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin$/);
}

test.describe("admin legal (#176)", () => {
  test("adds, edits, hides and deletes a privacy section with undo", async ({ page }) => {
    await login(page);
    await page.goto("/admin/rechtliches");
    const sections = page.getByTestId("legal-section");
    await expect(sections.first()).toBeVisible();
    const before = await sections.count();

    await page.getByTestId("legal-add").click();
    await expect(sections).toHaveCount(before + 1);
    const created = sections.last();

    const name = `E2E ${Date.now()}`;
    const patched = page.waitForResponse(
      (r) => r.url().includes("/api/admin/privacy-sections/") && r.request().method() === "PATCH",
    );
    await created.locator("input[lang=de]").fill(name);
    expect((await patched).status()).toBe(200);
    await expect(created).toContainText(name);

    await created.locator("textarea[lang=de]").fill("Testtext mit [Link](https://example.ch)");
    await expect(created.locator("textarea[lang=de]")).toHaveValue(/Testtext/);

    await created.getByRole("switch").check({ force: true });

    await created.getByTestId("legal-delete").click();
    await expect(sections).toHaveCount(before);
    await page.getByRole("button", { name: /Rückgängig/ }).click();
    await expect(sections).toHaveCount(before + 1);
    await expect(sections.last()).toContainText(name);

    // cleanup
    await sections.last().getByTestId("legal-delete").click();
    await expect(sections).toHaveCount(before);
  });

  test("works on a 360 px wide screen without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto("/admin/rechtliches");
    await expect(page.getByTestId("legal-add")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("admin access links", () => {
  test("creates a link, blocks it and deletes it with undo", async ({ page }) => {
    await login(page);
    await page.goto("/admin/zugangslinks");
    const create = page.getByTestId("access-create");
    await expect(create).toBeDisabled();

    const label = `E2E ${Date.now()}`;
    const field = page.getByTestId("access-label");
    await field.focus();
    await field.blur();
    await expect(page.getByText("Bitte angeben, für wen der Link ist.")).toBeVisible();
    await field.fill(label);
    await expect(create).toBeEnabled();
    await create.click();

    const row = page.getByTestId("access-row").filter({ hasText: label });
    await expect(row).toBeVisible();
    await expect(row.getByTestId("access-delete")).toHaveCount(0);

    await row.getByRole("switch").uncheck({ force: true });
    await expect(row.getByTestId("access-delete")).toBeVisible();

    await row.getByTestId("access-delete").click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: /Rückgängig/ }).click();
    await expect(page.getByTestId("access-row").filter({ hasText: label })).toBeVisible();

    // cleanup
    await page
      .getByTestId("access-row")
      .filter({ hasText: label })
      .getByTestId("access-delete")
      .click();
    await expect(page.getByTestId("access-row").filter({ hasText: label })).toHaveCount(0);
  });
});
