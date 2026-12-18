import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

const isReadme = (method: string) => (r: import("@playwright/test").Response) =>
  r.url().includes("/api/admin/readmes/") && r.request().method() === method;

test("admin creates an application, links an access key, edits the letter and deletes with undo", async ({
  page,
}) => {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);

  // The old routes redirect to the new page.
  await page.goto("/admin/readmes");
  await page.waitForURL(/\/admin\/bewerbungen$/);

  const company = `E2E Firma ${Date.now()}`;
  await page.getByTestId("app-new").click();
  await page.waitForURL(/\/admin\/bewerbungen\/neu$/);

  // Company is required: inline error, nothing is saved yet.
  await page.locator("#app-company").focus();
  await page.locator("#app-company").blur();
  await expect(page.locator("#app-company-err")).toHaveText(/Pflichtfeld|Required/);

  const created = page.waitForResponse(isReadme("POST"));
  await page.locator("#app-company").fill(company);
  expect((await created).status()).toBe(201);
  await page.waitForURL(/\/admin\/bewerbungen\/\d+$/);

  // Access link labelled with the company.
  const keyCreated = page.waitForResponse(
    (r) => r.url().includes("/api/access-keys/") && r.request().method() === "POST",
  );
  await page.getByTestId("app-key-new").click();
  expect((await keyCreated).status()).toBe(201);
  await expect(page.getByTestId("app-key")).toContainText(company);

  // Letter text (German) is autosaved.
  const patched = page.waitForResponse(isReadme("PATCH"));
  await page.locator("textarea[lang='de']").first().fill("Sehr geehrte Damen und Herren");
  expect((await patched).status()).toBe(200);

  // Delete: no dialog, toast with undo, back on the list; undo restores it.
  const deleted = page.waitForResponse(isReadme("DELETE"));
  await page.getByTestId("app-delete").click();
  expect((await deleted).status()).toBe(204);
  await page.waitForURL(/\/admin\/bewerbungen$/);
  await expect(page.getByTestId("app-row").filter({ hasText: company })).toHaveCount(0);

  const restored = page.waitForResponse(isReadme("POST"));
  await page.getByRole("button", { name: /Rueckgaengig|Undo/ }).click();
  expect((await restored).status()).toBe(201);
  await page.waitForURL(/\/admin\/bewerbungen\/\d+$/);
  await expect(page.locator("#app-company")).toHaveValue(company);

  // Clean up: delete again (the access link stays by design).
  const cleaned = page.waitForResponse(isReadme("DELETE"));
  await page.getByTestId("app-delete").click();
  expect((await cleaned).status()).toBe(204);
});
