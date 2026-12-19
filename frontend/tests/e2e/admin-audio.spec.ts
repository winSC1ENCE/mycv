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

async function login(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("mycv:locale", "de"));
  await page.goto("/login");
  await page.fill("#username", auth.username);
  await page.fill("#password", auth.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/admin$/);
}

// Runs against the e2e backend (fresh DB from global setup, no ELEVENLABS_API_KEY).
test.describe("admin audio (U5)", () => {
  test("settings, station text, approval, plan and dry run", async ({ page }) => {
    await login(page);
    await page.getByRole("navigation").getByRole("link", { name: "Audio" }).click();
    await page.waitForURL(/\/admin\/audio$/);
    await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();

    // Settings: both switches on and voice id (autosave).
    const settingsSaved = () =>
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/audio/settings/") && r.request().method() === "PATCH",
      );
    let saved = settingsSaved();
    await page.getByTestId("audio-show-enabled").getByRole("switch").check();
    expect((await saved).status()).toBe(200);
    saved = settingsSaved();
    await page.getByTestId("audio-timetravel-enabled").getByRole("switch").check();
    expect((await saved).status()).toBe(200);
    saved = settingsSaved();
    await page.getByTestId("audio-voice").fill("e2eVoice");
    const voiceResponse = await saved;
    expect(voiceResponse.status()).toBe(200);
    expect((await voiceResponse.json()).radio_voice_id).toBe("e2eVoice");

    // Station text in the "Sendung" tab: the row opens the editor; typing creates the draft.
    await page.getByTestId("audio-tab-show").click();
    await page.getByTestId("speech-station-role-toggle").click();
    const station = page.getByTestId("speech-station-role");
    const created = page.waitForResponse(
      (r) => r.url().includes("/api/admin/speech-texts/") && r.request().method() === "POST",
    );
    await station.locator("textarea[lang=de]").fill("Ich entwickle Software fuer die Messtechnik.");
    expect((await created).status()).toBe(201);
    await expect(station.getByTestId("speech-station-role-status-de")).toHaveAttribute(
      "data-state",
      "draft",
    );
    await station.getByTestId("speech-station-role-approve-de").click();
    await expect(station.getByTestId("speech-station-role-status-de")).toHaveAttribute(
      "data-state",
      "approved",
    );

    // Audio hint and the generate button of the entry: no clip yet, dry run without a key.
    await expect(station.getByTestId("speech-station-role-audio-de")).toHaveAttribute(
      "data-match",
      "none",
    );
    await station.getByTestId("speech-station-role-generate-de").click();
    const offer = station.getByTestId("speech-station-role-offer-de");
    await expect(offer).toContainText("Trockenlauf");
    await station.getByTestId("speech-station-role-generate-confirm-de").click();
    await expect(station).toContainText("Trockenlauf: ELEVENLABS_API_KEY");
    await station.getByTestId("speech-station-role-generate-cancel-de").click();
    await expect(offer).toBeHidden();

    // A second draft (EN) stays for "approve all drafts" below.
    const createdEn = page.waitForResponse(
      (r) => r.url().includes("/api/admin/speech-texts/") && r.request().method() === "POST",
    );
    await station.locator("textarea[lang=en]").fill("I build software for metrology.");
    expect((await createdEn).status()).toBe(201);
    await expect(page.getByTestId("speech-station-role-chip-en")).toHaveAttribute(
      "data-state",
      "draft",
    );
    await expectA11yClean(page);

    // Plan: one entry, no key on the server -> dry run hint; generating answers 409.
    await page.getByTestId("audio-tab-generate").click();
    const generate = page.getByTestId("audio-generate");
    await generate.getByTestId("audio-plan").click();
    await expect(generate.getByTestId("audio-plan-count")).toHaveText("1 Text");
    await expect(generate.getByTestId("audio-problem-no_api_key")).toContainText("Trockenlauf");
    await generate.getByTestId("audio-generate-confirm").click();
    await expect(generate.getByTestId("audio-generate-error")).toContainText(
      "Trockenlauf: ELEVENLABS_API_KEY",
    );

    // Approve all drafts: count first, then confirm; the EN chip turns approved.
    const drafts = page.getByTestId("audio-approve-drafts");
    await drafts.getByTestId("audio-approve-drafts-count").click();
    await expect(drafts.getByTestId("audio-approve-drafts-found")).toContainText("abgenommen");
    await drafts.getByTestId("audio-approve-drafts-confirm").click();
    await expect(drafts.getByTestId("audio-approve-drafts-result")).toContainText("abgenommen.");
    await expect(page.getByTestId("speech-station-role-chip-en")).toHaveAttribute(
      "data-state",
      "approved",
    );
    await expectA11yClean(page);

    // Time travel tab: intro rows and chapter groups.
    await page.getByTestId("audio-tab-timetravel").click();
    await expect(page.getByTestId("speech-intro-all-row")).toBeVisible();
    await expectA11yClean(page);

    // Leave the shared DB as found: audio off again.
    await page.getByTestId("audio-tab-overview").click();
    saved = settingsSaved();
    await page.getByTestId("audio-show-enabled").getByRole("switch").uncheck();
    expect((await saved).status()).toBe(200);
    saved = settingsSaved();
    await page.getByTestId("audio-timetravel-enabled").getByRole("switch").uncheck();
    expect((await saved).status()).toBe(200);
  });

  test("works on a 360 px wide screen without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto("/admin/audio");
    await page.getByTestId("audio-tab-show").click();
    await page.getByTestId("speech-station-role-toggle").click();
    await expect(page.getByTestId("speech-station-role")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
