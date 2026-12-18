import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expectA11yClean } from "./helpers/a11y";

const _here = dirname(fileURLToPath(import.meta.url));
const auth = JSON.parse(readFileSync(resolve(_here, ".auth.json"), "utf-8")) as {
  username: string;
  password: string;
};

const isChapterCall = (method: string) => (r: import("@playwright/test").Response) =>
  /\/api\/admin\/chapters\/(\d+\/)?$/.test(r.url()) && r.request().method() === method;
const isCertCall = (method: string) => (r: import("@playwright/test").Response) =>
  /\/api\/certificates\/(\d+\/)?$/.test(r.url()) && r.request().method() === method;

async function login(page: Page): Promise<void> {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
}

/** Open the list through the app (a hard load of an admin URL can bounce to the login). */
async function openList(page: Page): Promise<void> {
  await page.goto("/admin/kapitel");
  await expect(page.locator("[data-testid=chapter-search]")).toBeVisible();
}

const row = (page: Page, title: string) =>
  page.locator('[data-testid="chapter-row"]', { hasText: title });

test.describe.configure({ mode: "serial" });

const stamp = Date.now();
const title = `E2E Kapitel ${stamp}`;
let chapterId = 0;

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("a new chapter is created by autosave once title and start are valid", async ({ page }) => {
  await page.goto("/admin/kapitel/neu");
  await page.locator("input[lang='en']").first().fill(title);
  await page.getByLabel("Organisation", { exact: false }).first().fill("E2E Org");
  const created = page.waitForResponse(isChapterCall("POST"));
  await page.locator("input[aria-label$='Year']").first().fill("2020");
  await page.locator("input[aria-label$='Month']").first().fill("3");
  const resp = await created;
  expect(resp.status()).toBe(201);
  const body = (await resp.json()) as { id: number; visibility: string };
  chapterId = body.id;
  // New chapters start private and the slug is not part of the form (E2, E3).
  expect(body.visibility).toBe("private");
  await expect(page).toHaveURL(new RegExp(`/admin/kapitel/${chapterId}$`));
  await expect(page.locator("[data-testid=cert-add]")).toBeVisible();
  await expect(page.getByText(/slug/i)).toHaveCount(0);
});

test("edits autosave and persist", async ({ page }) => {
  await page.goto(`/admin/kapitel/${chapterId}`);
  await expect(page.locator("#f-location")).toBeVisible();
  const patched = page.waitForResponse(isChapterCall("PATCH"));
  await page.locator("#f-location").fill("Bern");
  expect((await patched).status()).toBe(200);
  await page.reload();
  await expect(page.locator("#f-location")).toHaveValue("Bern");
});

test("list shows the chapter, filters and the 'with certificate' chip", async ({ page }) => {
  await openList(page);
  await page.locator("[data-testid=chapter-search]").fill(title);
  await expect(row(page, title)).toHaveCount(1);
  await expect(row(page, title).locator('[data-testid="visibility-badge"]')).toBeVisible();
  await page.locator("[data-testid=filter-cert]").click();
  await expect(row(page, title)).toHaveCount(0);
  await page.locator("[data-testid=filter-cert]").click();
  await page.locator("[data-testid=filter-hobby]").click();
  await expect(row(page, title)).toHaveCount(0);
});

test("a certificate is added, gets a file and is shown with the radio hint", async ({ page }) => {
  await page.goto(`/admin/kapitel/${chapterId}`);
  await page.locator("[data-testid=cert-add]").click();
  const created = page.waitForResponse(isCertCall("POST"));
  await page.locator(".cert-edit input[lang='en']").fill("E2E Zertifikat");
  await page.locator(".cert-edit input[id$='-issuer']").fill("E2E Issuer");
  await page.locator(".cert-edit input[id$='-date']").fill("2022-05-06");
  expect((await created).status()).toBe(201);
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  const patched = page.waitForResponse(isCertCall("PATCH"));
  await page
    .locator("[data-testid=cert-file-input]")
    .setInputFiles({ name: "z.pdf", mimeType: "application/pdf", buffer: pdf });
  expect((await patched).status()).toBe(200);
  await expect(page.locator("[data-testid=badge-radio]")).toBeVisible();
  await expect(page.locator("[data-testid=cert-hint]")).toContainText(/Kachel 2|tile 2/);
});

test("a deleted certificate comes back with undo", async ({ page }) => {
  await page.goto(`/admin/kapitel/${chapterId}`);
  await expect(page.locator("[data-testid=cert-row]")).toHaveCount(1);
  const del = page.waitForResponse(isCertCall("DELETE"));
  await page.locator("[data-testid=cert-delete]").click();
  expect((await del).status()).toBe(204);
  await expect(page.locator("[data-testid=cert-row]")).toHaveCount(0);
  const recreated = page.waitForResponse(isCertCall("POST"));
  await page.getByRole("button", { name: /Rueckgaengig|Rückgängig|Undo/ }).click();
  expect((await recreated).status()).toBe(201);
  await expect(page.locator("[data-testid=cert-row]")).toHaveCount(1);
});

test("duplicate creates a private copy and opens it", async ({ page }) => {
  await openList(page);
  await page.locator("[data-testid=chapter-search]").fill(title);
  const posted = page.waitForResponse(isChapterCall("POST"));
  await row(page, title).locator("[data-testid=chapter-duplicate]").click();
  const resp = await posted;
  expect(resp.status()).toBe(201);
  const copy = (await resp.json()) as { id: number; visibility: string };
  expect(copy.visibility).toBe("private");
  await expect(page).toHaveURL(new RegExp(`/admin/kapitel/${copy.id}$`));
  // tidy up the copy
  const del = page.waitForResponse(isChapterCall("DELETE"));
  await page.locator("[data-testid=chapter-delete]").click();
  expect((await del).status()).toBe(204);
});

test("pages have no serious a11y violations", async ({ page }) => {
  await openList(page);
  await expectA11yClean(page);
  await page.goto(`/admin/kapitel/${chapterId}`);
  await expect(page.locator("#f-location")).toBeVisible();
  await expectA11yClean(page);
});

test("delete has no dialog; undo restores, then the chapter is removed for good", async ({
  page,
}) => {
  await page.goto(`/admin/kapitel/${chapterId}`);
  await expect(page.locator("#f-location")).toBeVisible();
  page.on("dialog", () => {
    throw new Error("no confirmation dialog expected");
  });
  const del = page.waitForResponse(isChapterCall("DELETE"));
  await page.locator("[data-testid=chapter-delete]").click();
  expect((await del).status()).toBe(204);
  await expect(page).toHaveURL(/\/admin\/kapitel$/);
  const restored = page.waitForResponse(isChapterCall("POST"));
  await page.getByRole("button", { name: /Rueckgaengig|Rückgängig|Undo/ }).click();
  const back = (await (await restored).json()) as { id: number };
  // remove the restored chapter (and its certificate) to leave nothing behind
  await page.goto(`/admin/kapitel/${back.id}`);
  const del2 = page.waitForResponse(isChapterCall("DELETE"));
  await page.locator("[data-testid=chapter-delete]").click();
  expect((await del2).status()).toBe(204);
});
