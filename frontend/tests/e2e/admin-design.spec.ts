import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

test("admin picks a radio palette and a PDF format, both autosave", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
  await page.goto("/admin/design");

  const grid = page.getByTestId("palette-grid");
  await expect(grid.locator("[data-palette]")).toHaveCount(12);

  const saved = page.waitForResponse(
    (r) => /\/api\/cv\/[^/]+\/$/.test(r.url()) && r.request().method() === "PATCH",
  );
  await grid.locator('[data-palette="Sand Marine"]').click();
  await expect(grid.locator('[data-palette="Sand Marine"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const resp = await saved;
  expect(resp.status()).toBe(200);
  expect(((await resp.json()) as { radio_palette: string }).radio_palette).toBe("Sand Marine");

  const format = page
    .getByTestId("pdf-format")
    .getByRole("button", { name: "Einseiter zweispaltig" });
  const savedFormat = page.waitForResponse(
    (r) => /\/api\/cv\/[^/]+\/$/.test(r.url()) && r.request().method() === "PATCH",
  );
  await format.click();
  const respFormat = await savedFormat;
  const body = (await respFormat.json()) as { pdf_design: string; pdf_variant: string };
  expect(body.pdf_design).toBe("b");
  expect(body.pdf_variant).toBe("onepager");
});

test("design page fits a 360 px screen without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
  await page.goto("/admin/design");
  await expect(page.getByTestId("palette-grid")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
