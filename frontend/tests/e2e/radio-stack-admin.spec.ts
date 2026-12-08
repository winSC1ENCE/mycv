import { expect, test } from "@playwright/test";
import { pocCvBody } from "./helpers/poc-data";
import { TID, presetId } from "../../src/radio/testids";

// #121: the station Stack lists only technologies flagged show_in_radio (level = skill level),
// the station Sprachen reads the category "Languages"; the preset subtitle follows the same data.

const tech = (id: number, name: string, show: boolean) => ({
  id,
  name,
  slug: name.toLowerCase(),
  category: "",
  order: id,
  show_in_radio: show,
});

const skillCategories = [
  {
    id: 1,
    name: "Programming",
    name_de: "",
    slug: "programming",
    order: 1,
    skills: [
      {
        id: 1,
        name: "Backend",
        name_de: "",
        level: 5,
        order: 1,
        show_in_pdf: true,
        technologies: [tech(1, "Rust", true), tech(2, "Hidden", false)],
      },
      {
        id: 2,
        name: "Ops",
        name_de: "",
        level: 3,
        order: 2,
        show_in_pdf: true,
        technologies: [tech(3, "Nix", true)],
      },
    ],
  },
  {
    id: 2,
    name: "Languages",
    name_de: "Sprachen",
    slug: "languages",
    order: 2,
    skills: [
      {
        id: 3,
        name: "German",
        name_de: "Deutsch",
        level: 5,
        order: 1,
        show_in_pdf: true,
        technologies: [],
      },
    ],
  },
];

test("stack and languages come from the admin data", async ({ page }) => {
  await page.route(/\/api\/cv\/(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...pocCvBody(true), skill_categories: skillCategories }),
    }),
  );
  await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
  await page.goto("/");
  await expect(page.getByTestId(presetId("stack"))).toContainText("Rust · Nix");
  await page.getByTestId(presetId("stack")).click();
  const stack = page.locator('.pl [data-station="stack"]');
  await expect(stack.locator(".sk-r b")).toHaveText(["Rust", "Nix"]);
  await page.getByTestId(TID.playerClose).click();
  await page.getByTestId(presetId("lang")).click();
  await expect(page.locator('.pl [data-station="lang"] .lg b')).toHaveText(["Deutsch"]);
});
