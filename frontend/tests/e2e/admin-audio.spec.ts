import { test, expect, type Page, type Route } from "@playwright/test";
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

type Lang = "de" | "en";

interface MockText {
  id: number;
  kind: string;
  chapter: number | null;
  chapter_title: string;
  key: string;
  lang: Lang;
  text: string;
  status: "draft" | "approved";
  state: "draft" | "approved";
  approved_at: string | null;
  approved_source_hash: string;
  source_hash: string;
  characters: number;
  estimated_seconds: number;
  clip: null;
  updated_at: string;
}

/**
 * In-memory stand-in for the audio admin API (contract section 5), used while the e2e backend
 * has no audio endpoints yet. Generating answers like a server without ELEVENLABS_API_KEY.
 */
async function mockAudioApi(page: Page): Promise<void> {
  let clock = 0;
  const now = (): string => new Date(Date.UTC(2026, 11, 19, 10, 0, clock++)).toISOString();
  const settings = {
    radio_audio_enabled: false,
    radio_voice_id: "",
    radio_audio_model: "eleven_multilingual_v2",
    radio_audio_langs: ["de", "en"] as Lang[],
    updated_at: now(),
  };
  const texts: MockText[] = [];
  let nextId = 1;

  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const withLength = (t: MockText): MockText => ({
    ...t,
    characters: t.text.length,
    estimated_seconds: Math.round((t.text.length / 15) * 10) / 10,
  });
  const inPlan = () =>
    texts.filter(
      (t) => t.status === "approved" && t.text && settings.radio_audio_langs.includes(t.lang),
    );

  await page.route(/\/api\/admin\/(speech-texts|audio)\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/admin/, "");
    const method = req.method();
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    const one = /^\/speech-texts\/(\d+)\/(approve\/|unapprove\/)?$/.exec(path);

    if (path === "/speech-texts/" && method === "GET") {
      const q = url.searchParams;
      return json(
        route,
        200,
        texts.filter(
          (t) =>
            (!q.get("kind") || t.kind === q.get("kind")) &&
            (!q.get("chapter") || String(t.chapter) === q.get("chapter")) &&
            (!q.get("lang") || t.lang === q.get("lang")),
        ),
      );
    }
    if (path === "/speech-texts/" && method === "POST") {
      const created = withLength({
        id: nextId++,
        kind: String(body.kind),
        chapter: (body.chapter as number | null) ?? null,
        chapter_title: "",
        key: String(body.key ?? ""),
        lang: body.lang as Lang,
        text: String(body.text ?? "").trim(),
        status: "draft",
        state: "draft",
        approved_at: null,
        approved_source_hash: "",
        source_hash: "",
        characters: 0,
        estimated_seconds: 0,
        clip: null,
        updated_at: now(),
      });
      texts.push(created);
      return json(route, 201, created);
    }
    if (one) {
      const index = texts.findIndex((t) => t.id === Number(one[1]));
      if (index < 0) return json(route, 404, { detail: "Not found." });
      const current = texts[index];
      let next = current;
      if (one[2] === "approve/") {
        if (!current.text) return json(route, 400, { code: "empty_text" });
        next = { ...current, status: "approved", state: "approved", approved_at: now() };
      } else if (one[2] === "unapprove/") {
        next = { ...current, status: "draft", state: "draft", approved_at: null };
      } else if (method === "PATCH") {
        const text = String(body.text ?? "").trim();
        next =
          text === current.text
            ? current
            : { ...current, text, status: "draft", state: "draft", approved_at: null };
      }
      next = withLength({ ...next, updated_at: now() });
      texts[index] = next;
      return json(route, 200, next);
    }
    if (path === "/speech-texts/repetitions/") {
      return json(route, 200, { lang: null, results: [] });
    }
    if (path === "/audio/settings/") {
      if (method === "PATCH") {
        const { expected_updated_at: _lock, ...patch } = body;
        Object.assign(settings, patch, { updated_at: now() });
      }
      return json(route, 200, settings);
    }
    if (path === "/audio/summary/") {
      const count = (state: string) => texts.filter((t) => t.state === state).length;
      return json(route, 200, {
        enabled: settings.radio_audio_enabled,
        langs: settings.radio_audio_langs,
        counts: { draft: count("draft"), approved: count("approved"), generated: 0, stale: 0 },
        missing: 0,
        clips: 0,
        orphan_clips: 0,
      });
    }
    if (path === "/audio/plan/") {
      const items = inPlan().map((t) => ({
        speech_text_id: t.id,
        kind: t.kind,
        chapter: t.chapter,
        key: t.key,
        lang: t.lang,
        label: t.kind === "chapter" ? `chapter:${t.chapter}` : `${t.kind}:${t.key}`,
        characters: t.text.length,
        text_hash: `hash${t.id}`,
      }));
      const characters = items.reduce((n, i) => n + i.characters, 0);
      return json(route, 200, {
        voice_id: settings.radio_voice_id,
        model: settings.radio_audio_model,
        settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true },
        ready: items.length > 0 && settings.radio_voice_id !== "",
        problems: [...(settings.radio_voice_id ? [] : ["no_voice_id"]), "no_api_key"],
        api_key_present: false,
        items,
        count: items.length,
        characters,
        estimated_seconds: Math.round((characters / 15) * 10) / 10,
        cached: 0,
        price_per_1k_chars: null,
        currency: "USD",
        estimated_cost: null,
        token: "e2e-token",
      });
    }
    if (path === "/audio/generate/") {
      return json(route, 409, {
        code: "no_api_key",
        detail: "ELEVENLABS_API_KEY is not set on the server: dry run only, nothing was generated.",
      });
    }
    if (path === "/audio/clips/") return json(route, 200, []);
    if (path === "/audio/cleanup/") {
      return json(route, 200, method === "POST" ? { deleted: 0 } : { count: 0, ids: [] });
    }
    return json(route, 404, { detail: "Not found." });
  });
}

/** True once the e2e backend serves the audio admin API (anonymous answer 403, not 404). */
async function backendHasAudio(page: Page): Promise<boolean> {
  const res = await page.request.get("/api/admin/audio/summary/");
  return res.status() !== 404;
}

test.describe("admin audio (U5)", () => {
  test.beforeEach(async ({ page }) => {
    if (!(await backendHasAudio(page))) await mockAudioApi(page);
  });

  test("settings, station text, approval, plan and dry run", async ({ page }) => {
    await login(page);
    await page.getByRole("navigation").getByRole("link", { name: "Audio" }).click();
    await page.waitForURL(/\/admin\/audio$/);
    await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();

    // Settings: switch on and voice id (autosave).
    const settingsSaved = () =>
      page.waitForResponse(
        (r) => r.url().includes("/api/admin/audio/settings/") && r.request().method() === "PATCH",
      );
    let saved = settingsSaved();
    await page.getByTestId("audio-enabled").getByRole("switch").check();
    expect((await saved).status()).toBe(200);
    saved = settingsSaved();
    await page.getByTestId("audio-voice").fill("e2eVoice");
    const voiceResponse = await saved;
    expect(voiceResponse.status()).toBe(200);
    expect((await voiceResponse.json()).radio_voice_id).toBe("e2eVoice");

    // Station text: typing creates the draft, then approve it.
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

    // Plan: one entry, no key on the server -> dry run hint; generating answers 409.
    const generate = page.getByTestId("audio-generate");
    await generate.getByTestId("audio-plan").click();
    await expect(generate.getByTestId("audio-plan-count")).toHaveText("1 Text");
    await expect(generate.getByTestId("audio-problem-no_api_key")).toContainText("Trockenlauf");
    await generate.getByTestId("audio-generate-confirm").click();
    await expect(generate.getByTestId("audio-generate-error")).toContainText(
      "Trockenlauf: ELEVENLABS_API_KEY",
    );

    await expectA11yClean(page);

    // Leave the shared DB as found: audio off again.
    saved = settingsSaved();
    await page.getByTestId("audio-enabled").getByRole("switch").uncheck();
    expect((await saved).status()).toBe(200);
  });

  test("works on a 360 px wide screen without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto("/admin/audio");
    await expect(page.getByTestId("speech-station-role")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
