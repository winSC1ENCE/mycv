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

const isChapterWrite = (method: string) => (r: import("@playwright/test").Response) =>
  r.url().includes("/api/admin/chapters/") && r.request().method() === method;

async function login(page: Page): Promise<void> {
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin/);
}

/**
 * Open the chapters page through the sidebar. A hard load of /admin/chapters
 * would bounce to /login (the router guard runs before auth.init() finished).
 */
async function openChapters(page: Page): Promise<void> {
  await page.locator('a.admin-nav__link[href="/admin/chapters"]').click();
  await page.waitForURL(/\/admin\/chapters/);
  await expect(page.getByRole("heading", { level: 1, name: "Chapters" })).toBeVisible();
  await expect(page.getByText("Loading")).toHaveCount(0);
}

/** Fill the year (and optionally month) of a date field identified by its legend. */
async function fillDate(page: Page, legend: string, year: string, month?: string): Promise<void> {
  const field = page.locator("fieldset.date-field", { hasText: legend }).first();
  await field.getByPlaceholder("Year").fill(year);
  if (month) await field.getByPlaceholder("Month").fill(month);
}

const formSelect = (page: Page, label: string) =>
  page.locator(".form-panel label", { hasText: new RegExp(`^\\s*${label}`) }).locator("select");
const filterSelect = (page: Page, label: string) =>
  page.locator(".chapter-filter label", { hasText: new RegExp(`^\\s*${label}`) }).locator("select");

const row = (page: Page, title: string) =>
  page.locator('[data-test="chapter-row"]', { hasText: title });

async function save(page: Page, method: "POST" | "PATCH"): Promise<number> {
  const done = page.waitForResponse(isChapterWrite(method));
  await page.locator(".form-panel button[type='submit']").click();
  return (await done).status();
}

test.describe.configure({ mode: "serial" });

const stamp = Date.now();
const workTitle = `E2E Work ${stamp}`;
const hobbyTitle = `E2E Hobby ${stamp}`;
const projectTitle = `E2E Project ${stamp}`;

test.beforeEach(async ({ page }) => {
  await login(page);
  await openChapters(page);
});

test("create a work chapter with month precision", async ({ page }) => {
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await page.getByLabel("Title (EN)", { exact: true }).fill(workTitle);
  await page.getByLabel("Organisation", { exact: true }).fill("E2E Org");
  await fillDate(page, "Start", "2020", "3");
  // work defaults to "until today"
  expect(await save(page, "POST")).toBe(201);
  await expect(page.locator(".form-panel")).toBeHidden();
  const created = row(page, workTitle);
  await expect(created).toHaveCount(1);
  await expect(created).toContainText("2020-03-01");
  await expect(created.locator('[data-test="visibility-badge"]')).toHaveText("Public");
});

test("create a hobby without start and a project", async ({ page }) => {
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await formSelect(page, "Kind").selectOption("hobby");
  await page.getByLabel("Title (EN)", { exact: true }).fill(hobbyTitle);
  expect(await save(page, "POST")).toBe(201);
  await expect(row(page, hobbyTitle)).toContainText("?");

  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await formSelect(page, "Kind").selectOption("project");
  await page.getByLabel("Title (EN)", { exact: true }).fill(projectTitle);
  await formSelect(page, "Subtype").selectOption("code");
  await fillDate(page, "Start", "2021", "6");
  await formSelect(page, "Visibility").selectOption("key");
  await page.getByLabel("until today").uncheck();
  await fillDate(page, "End", "2021", "8");
  expect(await save(page, "POST")).toBe(201);
  const created = row(page, projectTitle);
  await expect(created).toContainText("2021-06-01 - 2021-08-31");
  await expect(created.locator('[data-test="visibility-badge"]')).toHaveText("With key");
});

test("edit a chapter and persist the change", async ({ page }) => {
  await row(page, workTitle).getByRole("button", { name: "Edit" }).click();
  const newTitle = `${workTitle} edited`;
  await page.getByLabel("Title (EN)", { exact: true }).fill(newTitle);
  await formSelect(page, "Visibility").selectOption("private");
  expect(await save(page, "PATCH")).toBe(200);
  await page.locator('a.admin-nav__link[href="/admin/dashboard"]').click();
  await openChapters(page);
  const edited = row(page, newTitle);
  await expect(edited).toHaveCount(1);
  await expect(edited.locator('[data-test="visibility-badge"]')).toHaveText("Private");
});

test("an unchanged save keeps the subtype and sends only the token (#162)", async ({ page }) => {
  await row(page, projectTitle).getByRole("button", { name: "Edit" }).click();
  await expect(formSelect(page, "Subtype")).toHaveValue("code");
  const request = page.waitForRequest(
    (r) => r.url().includes("/api/admin/chapters/") && r.method() === "PATCH",
  );
  expect(await save(page, "PATCH")).toBe(200);
  const body = (await request).postDataJSON() as Record<string, unknown>;
  expect(Object.keys(body)).toEqual(["expected_updated_at"]);
  await row(page, projectTitle).getByRole("button", { name: "Edit" }).click();
  await expect(formSelect(page, "Subtype")).toHaveValue("code");
});

test("a stale form is refused with 409 and offers a reload (#162)", async ({ page }) => {
  await row(page, projectTitle).getByRole("button", { name: "Edit" }).click();
  // Pretend the form was loaded long ago: the stored record is newer than the token.
  await page.route("**/api/admin/chapters/*/", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    await route.continue({
      postData: JSON.stringify({ ...body, expected_updated_at: "2000-01-01T00:00:00+00:00" }),
    });
  });
  await page.getByLabel("Title (EN)", { exact: true }).fill(`${projectTitle} stale`);
  expect(await save(page, "PATCH")).toBe(409);
  await expect(page.locator(".form-panel [data-test='stale']")).toContainText(
    "Changed in the meantime",
  );
  await page.unroute("**/api/admin/chapters/*/");
  await page.locator(".form-panel [data-test='reload']").click();
  await expect(page.locator(".form-panel [data-test='stale']")).toHaveCount(0);
  await expect(page.getByLabel("Title (EN)", { exact: true })).toHaveValue(projectTitle);
});

test("filter by kind and visibility", async ({ page }) => {
  await filterSelect(page, "Kind").selectOption("hobby");
  await expect(row(page, hobbyTitle)).toHaveCount(1);
  await expect(row(page, projectTitle)).toHaveCount(0);

  await filterSelect(page, "Kind").selectOption("");
  await filterSelect(page, "Visibility").selectOption("key");
  await expect(row(page, projectTitle)).toHaveCount(1);
  await expect(row(page, hobbyTitle)).toHaveCount(0);
  for (const b of await page.locator('[data-test="visibility-badge"]').allTextContents()) {
    expect(b.trim()).toBe("With key");
  }
});

test("client validation: start is required for work", async ({ page }) => {
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await page.getByLabel("Title (EN)", { exact: true }).fill(`E2E NoStart ${stamp}`);
  await page.locator(".form-panel button[type='submit']").click();
  await expect(page.locator(".form-panel .form-error")).toContainText("Required.");
  await expect(page.locator(".form-panel")).toBeVisible();
});

test("server error for a missing start is shown at the field", async ({ page }) => {
  // The form blocks an empty start for work, so strip it from the request in
  // flight; the real backend then answers 400 {"start": [...]}.
  await page.route("**/api/admin/chapters/", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    await route.continue({ postData: JSON.stringify({ ...body, start: null }) });
  });
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await page.getByLabel("Title (EN)", { exact: true }).fill(`E2E ServerErr ${stamp}`);
  await fillDate(page, "Start", "2019", "1");
  expect(await save(page, "POST")).toBe(400);
  const startField = page.locator("fieldset.date-field", { hasText: "Start" }).first();
  await expect(startField.locator(".form-error")).toContainText("Start is required");
  await expect(page.locator(".form-panel")).toBeVisible();
  await expect(row(page, `E2E ServerErr ${stamp}`)).toHaveCount(0);
});

test("server error for an over-long title is shown at the field", async ({ page }) => {
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await page.getByLabel("Title (EN)", { exact: true }).fill("x".repeat(200));
  await fillDate(page, "Start", "2019", "1");
  expect(await save(page, "POST")).toBe(400);
  await expect(
    page.locator("label", { hasText: "Title (EN)" }).locator(".form-error"),
  ).toContainText("no more than 160");
});

test("admin chapters page has no serious a11y violations", async ({ page }) => {
  await expectA11yClean(page);
  await page.getByRole("button", { name: /Add chapter$/ }).click();
  await expect(page.locator(".form-panel")).toBeVisible();
  await expectA11yClean(page);
});

test("delete asks for confirmation and removes the chapter", async ({ page }) => {
  const title = `${workTitle} edited`;
  // dismiss: nothing happens
  page.once("dialog", (d) => void d.dismiss());
  await row(page, title).getByRole("button", { name: "Delete" }).click();
  await expect(row(page, title)).toHaveCount(1);
  // accept: row disappears
  page.once("dialog", (d) => void d.accept());
  const del = page.waitForResponse(isChapterWrite("DELETE"));
  await row(page, title).getByRole("button", { name: "Delete" }).click();
  expect((await del).status()).toBe(204);
  await expect(row(page, title)).toHaveCount(0);
  // tidy up the other rows created by this spec
  for (const t of [hobbyTitle, projectTitle]) {
    page.once("dialog", (d) => void d.accept());
    const r = page.waitForResponse(isChapterWrite("DELETE"));
    await row(page, t).getByRole("button", { name: "Delete" }).click();
    expect((await r).status()).toBe(204);
  }
});
