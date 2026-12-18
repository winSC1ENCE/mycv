import { expect, test } from "@playwright/test";
import { pocCvBody } from "./helpers/poc-data";
import { TID, presetId } from "../../src/radio/testids";

// Stack and languages come from the CV payload (`stack`, `languages`), the palette from
// `palette`; the preset subtitle follows the same data. No fallback to a static profile.

const stack = [
  { name: "Nix", level: 3, category: "Ops" },
  { name: "Rust", level: 5, category: "Code" },
];
const languages = [{ code: "DE", name: "German", name_de: "Deutsch", cefr: "C2" }];
const palette = {
  name: "Test",
  accent: "#aa3322",
  work: "#336699",
  school: "#aa3322",
  life: "#996633",
  bg: "#fafafa",
  surface: "#ffffff",
  ink: "#111111",
  muted: "#555555",
};

async function mock(page: import("@playwright/test").Page, extra: Record<string, unknown>) {
  await page.route(/\/api\/cv\/(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...pocCvBody(true), ...extra }),
    }),
  );
  await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
}

test("stack and languages come from the payload, sorted by level", async ({ page }) => {
  await mock(page, { stack, languages, palette });
  await page.goto("/");
  await expect(page.getByTestId(presetId("stack"))).toContainText("Rust · Nix");
  await page.getByTestId(presetId("stack")).click();
  await expect(page.locator('.pl [data-station="stack"] .sk-r b')).toHaveText(["Rust", "Nix"]);
  await page.getByTestId(TID.playerClose).click();
  await page.getByTestId(presetId("lang")).click();
  await expect(page.locator('.pl [data-station="lang"] .lg b')).toHaveText(["Deutsch"]);
});

test("an empty stack stays empty (no static fallback)", async ({ page }) => {
  await mock(page, { stack: [], languages: [] });
  await page.goto("/");
  await expect(page.getByTestId(presetId("stack"))).not.toContainText("Python");
  await expect(page.getByTestId(presetId("lang"))).not.toContainText("DE");
});

test("the palette is applied as CSS variables on the radio root", async ({ page }) => {
  await mock(page, { stack, languages, palette });
  await page.goto("/");
  const root = page.getByTestId(TID.root);
  await expect(root).toHaveCSS("--accent", "#aa3322");
  await expect(root).toHaveCSS("background-color", "rgb(250, 250, 250)");
});
