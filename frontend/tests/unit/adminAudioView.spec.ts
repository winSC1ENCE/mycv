import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import type { AudioClip, AudioPlan, SpeechText } from "@/api/admin/audio";

const api = vi.hoisted(() => ({
  listSpeechTexts: vi.fn(),
  createSpeechText: vi.fn(),
  updateSpeechText: vi.fn(),
  approve: vi.fn(),
  unapprove: vi.fn(),
  repetitions: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  summary: vi.fn(),
  plan: vi.fn(),
  generate: vi.fn(),
  clips: vi.fn(),
  cleanupPreview: vi.fn(),
  cleanup: vi.fn(),
}));
const chapterList = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ notify: vi.fn(), show: vi.fn() }));

vi.mock("@/api/admin/audio", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  audioApi: api,
}));
vi.mock("@/api/adminChapters", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  adminChapterApi: { list: chapterList },
}));
vi.mock("@/composables/useUndoToast", () => ({ useUndoToast: () => toast }));

import AdminAudioView from "@/views/admin/audio/AdminAudioView.vue";

function st(id: number, over: Partial<SpeechText> = {}): SpeechText {
  return {
    id,
    kind: "station",
    chapter: null,
    chapter_title: "",
    key: "role",
    lang: "de",
    text: "Ich baue Software.",
    status: "draft",
    state: "draft",
    approved_at: null,
    approved_source_hash: "",
    source_hash: "",
    characters: 18,
    estimated_seconds: 1.2,
    clip: null,
    audio: { match: "none", differs: [] },
    updated_at: `2026-12-19T10:00:0${id % 10}Z`,
    ...over,
  };
}

function clip(id: number, over: Partial<AudioClip> = {}): AudioClip {
  return {
    id,
    speech_text: 2,
    label: "station:role",
    text: "Hello",
    lang: "en",
    voice_id: "voice1",
    model: "eleven_v3",
    settings: { stability: 0.5, use_speaker_boost: true },
    text_hash: "0123456789abcdef0123",
    characters: 5,
    duration_ms: null,
    created_at: "2026-12-19T10:00:00Z",
    url: `/media/audio/${id}.mp3`,
    orphan: false,
    ...over,
  };
}

function plan(over: Partial<AudioPlan> = {}): AudioPlan {
  return {
    voice_id: "e2eVoice",
    model: "eleven_v3",
    settings: { stability: 0.5 },
    ready: true,
    problems: ["no_api_key"],
    api_key_present: false,
    items: [
      {
        speech_text_id: 2,
        kind: "station",
        chapter: null,
        key: "role",
        lang: "en",
        label: "station:role",
        characters: 5,
        text_hash: "h",
      },
    ],
    count: 1,
    characters: 5,
    estimated_seconds: 0.3,
    cached: 0,
    price_per_1k_chars: null,
    currency: "USD",
    estimated_cost: null,
    token: "tok",
    ...over,
  };
}

function httpError(status: number, data: Record<string, unknown> = {}) {
  return Object.assign(new Error(`HTTP ${status}`), { response: { status, data } });
}

class FakeAudio extends EventTarget {
  src = "";
  preload = "";
  play = vi.fn(async () => undefined);
  pause = vi.fn();
  removeAttribute(): void {
    this.src = "";
  }
}
const audios: FakeAudio[] = [];

const wrappers: VueWrapper[] = [];

async function mountView(locale: "de" | "en" = "de") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "admin-audio", component: AdminAudioView },
      { path: "/k/:id", name: "admin-chapter", component: { template: "<div />" } },
    ],
  });
  await router.push("/");
  const w = mount(AdminAudioView, {
    global: { plugins: [adminI18n(locale), router] },
    attachTo: document.body,
  });
  wrappers.push(w);
  await flushPromises();
  return w;
}

async function typeInto(w: VueWrapper, selector: string, value: string) {
  const el = w.get(selector);
  (el.element as HTMLTextAreaElement | HTMLInputElement).value = value;
  await el.trigger("input");
}

describe("AdminAudioView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetSaveStatus();
    Object.values(api).forEach((m) => m.mockReset());
    chapterList.mockReset();
    toast.notify.mockReset();
    audios.length = 0;
    vi.stubGlobal(
      "Audio",
      vi.fn(function () {
        const a = new FakeAudio();
        audios.push(a);
        return a;
      }),
    );
    api.getSettings.mockResolvedValue({
      radio_audio_show_enabled: false,
      radio_audio_timetravel_enabled: false,
      radio_voice_id: "",
      radio_audio_model: "eleven_v3",
      radio_audio_langs: ["de", "en"],
      updated_at: "2026-12-19T09:00:00Z",
    });
    api.listSpeechTexts.mockResolvedValue([
      st(1),
      st(2, {
        lang: "en",
        text: "Hello",
        status: "approved",
        state: "generated",
        clip: { id: 9, url: "/media/audio/9.mp3", created_at: "", duration_ms: null },
      }),
      st(3, { kind: "chapter", chapter: 7, key: "", chapter_title: "Job", state: "stale" }),
      st(4, { kind: "intro", key: "all", text: "Willkommen" }),
    ]);
    api.summary.mockResolvedValue({
      show: false,
      timetravel: false,
      langs: ["de", "en"],
      counts: { draft: 2, approved: 0, generated: 1, stale: 1 },
      missing: 1,
      clips: 1,
      orphan_clips: 1,
    });
    api.repetitions.mockResolvedValue({
      lang: null,
      results: [
        { id: 1, warnings: [{ type: "opening", phrase: "ich baue software", other_ids: [4] }] },
      ],
    });
    api.clips.mockResolvedValue([
      clip(9),
      clip(10, { label: "", speech_text: null, orphan: true }),
      clip(11, { label: "chapter:7", lang: "de" }),
      clip(12, { label: "intro:work" }),
      clip(13, { label: "outro" }),
      clip(14, { label: "weird" }),
    ]);
    chapterList.mockResolvedValue([
      {
        id: 7,
        title: "Job",
        title_de: "Stelle",
        visibility: "public",
      },
      { id: 8, title: "Hobby", title_de: "", visibility: "key" },
    ]);
    api.createSpeechText.mockImplementation(async (p: Partial<SpeechText>) =>
      st(20, { ...p, updated_at: "2026-12-19T11:00:00Z" }),
    );
    api.updateSpeechText.mockImplementation(async (id: number, p: { text: string }) =>
      st(id, { text: p.text, updated_at: "2026-12-19T12:00:00Z" }),
    );
    api.updateSettings.mockImplementation(async (p: Record<string, unknown>) => ({
      radio_audio_show_enabled: true,
      radio_audio_timetravel_enabled: false,
      radio_voice_id: "",
      radio_audio_model: "eleven_v3",
      radio_audio_langs: ["de", "en"],
      ...p,
      updated_at: "2026-12-19T09:30:00Z",
    }));
  });

  afterEach(() => {
    while (wrappers.length) wrappers.pop()?.unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the cards in contract order with states, counts and chapter issues", async () => {
    const w = await mountView();
    const titles = w.findAll("h2").map((h) => h.text());
    expect(titles).toEqual([
      "Einstellungen",
      "Sendung",
      "Intro und Outro",
      "Kapitel",
      "Wiederholungen",
      "Entwürfe abnehmen",
      "Erzeugen",
      "Clips",
    ]);
    expect(w.findAll("[data-testid^=speech-station-][data-testid$=-status-de]")).toHaveLength(6);
    expect(w.get("[data-testid=speech-station-role-status-de]").attributes("data-state")).toBe(
      "draft",
    );
    expect(w.get("[data-testid=speech-station-role-status-en]").text()).toContain("Erzeugt");
    expect(w.get("[data-testid=speech-station-stack-status-de]").text()).toContain("Fehlt");
    expect(w.get("[data-testid=speech-intro-all-status-de]").attributes("data-state")).toBe(
      "draft",
    );
    expect(w.find("[data-testid=speech-outro-all]").exists()).toBe(true);
    expect(w.get("[data-testid=audio-counts]").text()).toContain("Veraltet");
    const issues = w.findAll("[data-testid=audio-chapter-issue]").map((i) => i.text());
    expect(issues).toEqual(["Stelleveraltet DEfehlt EN", "Hobbyfehlt DE, EN"]);
    expect(w.get("[data-testid=audio-chapter-issue] a").attributes("href")).toBe("/k/7");
    // Characters and estimated duration of the typed text.
    expect(w.get("[data-testid=speech-station-role]").text()).toContain("18 Zeichen, etwa 1.2 s");
  });

  it("shows repetition warnings at the text and in the repetitions card", async () => {
    const w = await mountView();
    expect(w.get("[data-testid=speech-station-role-warnings-de]").text()).toContain(
      'Gleicher Satzanfang wie Intro Alle DE: "ich baue software"',
    );
    const reps = w.findAll("[data-testid=audio-repetition]");
    expect(reps).toHaveLength(1);
    expect(reps[0].text()).toContain("Station Rolle DE");
  });

  it("creates a text on first typing, then patches with the version token", async () => {
    const w = await mountView();
    await typeInto(w, "[data-testid=speech-station-stack] textarea[lang=de]", "Mein Stack.");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.createSpeechText).toHaveBeenCalledWith({
      kind: "station",
      chapter: null,
      key: "stack",
      lang: "de",
      text: "Mein Stack.",
    });
    expect(api.repetitions).toHaveBeenCalledTimes(2);
    expect(api.summary).toHaveBeenCalledTimes(2);

    await typeInto(w, "[data-testid=speech-station-stack] textarea[lang=de]", "Mein Stack!");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.updateSpeechText).toHaveBeenCalledWith(20, {
      text: "Mein Stack!",
      expected_updated_at: "2026-12-19T11:00:00Z",
    });
  });

  it("does not create a text that was typed and deleted again", async () => {
    const w = await mountView();
    await typeInto(w, "[data-testid=speech-station-exp] textarea[lang=en]", "   ");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.createSpeechText).not.toHaveBeenCalled();
  });

  it("treats a duplicate on create as a conflict and reloads", async () => {
    api.createSpeechText.mockRejectedValueOnce(httpError(400, { code: "duplicate" }));
    const w = await mountView();
    await typeInto(w, "[data-testid=speech-station-edu] textarea[lang=de]", "Studium.");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    const { useSaveStatus } = await import("@/composables/useSaveStatus");
    const status = useSaveStatus();
    expect(status.conflict.value).toBe(true);
    status.reload();
    await flushPromises();
    expect(api.getSettings).toHaveBeenCalledTimes(2);
  });

  it("approves a text (flushing the edit first) and withdraws the approval", async () => {
    api.approve.mockImplementation(async (id: number) =>
      st(id, { text: "Neu.", status: "approved", state: "approved" }),
    );
    api.unapprove.mockImplementation(async (id: number) => st(id, { text: "Neu." }));
    const w = await mountView();
    await typeInto(w, "[data-testid=speech-station-role] textarea[lang=de]", "Neu.");
    await w.get("[data-testid=speech-station-role-approve-de]").trigger("click");
    await flushPromises();
    expect(api.updateSpeechText).toHaveBeenCalledWith(1, {
      text: "Neu.",
      expected_updated_at: "2026-12-19T10:00:01Z",
    });
    expect(api.approve).toHaveBeenCalledWith(1, "2026-12-19T12:00:00Z");
    expect(w.get("[data-testid=speech-station-role-status-de]").text()).toContain("Abgenommen");

    await w.get("[data-testid=speech-station-role-unapprove-de]").trigger("click");
    await flushPromises();
    expect(api.unapprove).toHaveBeenCalledWith(1);
    expect(w.get("[data-testid=speech-station-role-status-de]").text()).toContain("Entwurf");
  });

  it("reports approve errors (empty text, conflict, other)", async () => {
    const w = await mountView();
    const button = () => w.get("[data-testid=speech-station-role-approve-de]");
    api.approve.mockRejectedValueOnce(httpError(400, { code: "empty_text" }));
    await button().trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=speech-station-role]").text()).toContain(
      "Vor dem Abnehmen einen Text schreiben.",
    );
    api.approve.mockRejectedValueOnce(httpError(409, { code: "stale_update" }));
    await button().trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=speech-station-role]").text()).toContain("Inzwischen geändert");
    api.approve.mockRejectedValueOnce(httpError(500));
    await button().trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=speech-station-role]").text()).toContain(
      "Die Aktion ist fehlgeschlagen.",
    );
  });

  it("does not approve when the pending save failed", async () => {
    api.updateSpeechText.mockRejectedValueOnce(httpError(500));
    const w = await mountView();
    await typeInto(w, "[data-testid=speech-station-role] textarea[lang=de]", "Kaputt.");
    await w.get("[data-testid=speech-station-role-approve-de]").trigger("click");
    await flushPromises();
    expect(api.approve).not.toHaveBeenCalled();
    expect(w.get("[data-testid=speech-station-role]").text()).toContain(
      "Die Aktion ist fehlgeschlagen.",
    );
  });

  it("plays a clip on click and stops on the second click", async () => {
    const w = await mountView();
    const listen = w.get("[data-testid=speech-station-role-listen-en]");
    expect(listen.text()).toContain("Anhören");
    await listen.trigger("click");
    expect(audios).toHaveLength(1);
    expect(audios[0].src).toBe("/media/audio/9.mp3");
    expect(audios[0].play).toHaveBeenCalled();
    expect(w.get("[data-testid=speech-station-role-listen-en]").text()).toContain("Stopp");
    await w.get("[data-testid=speech-station-role-listen-en]").trigger("click");
    expect(audios[0].pause).toHaveBeenCalled();
  });

  it("shows both audio switches, the transition hint and the tag hint", async () => {
    const w = await mountView();
    const settings = w.get("[data-testid=audio-settings]").text();
    expect(settings).toContain("Sendung starten");
    expect(settings).toContain("Zeitreise Podcast");
    expect(settings).toContain("Übergangston");
    expect(w.get("[data-testid=speech-station-role-tags-hint]").text()).toContain("[pause]");
    await w.get("[data-testid=audio-timetravel-enabled] input").setValue(true);
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        radio_audio_show_enabled: false,
        radio_audio_timetravel_enabled: true,
      }),
    );
    const en = (await mountView("en")).get("[data-testid=audio-settings]").text();
    expect(en).toContain("Start show");
    expect(en).toContain("Time travel podcast");
    expect(en).toContain("transition sound are unaffected");
  });

  it("autosaves the settings with the version token and validates the voice id", async () => {
    const w = await mountView();
    await w.get("[data-testid=audio-show-enabled] input").setValue(true);
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.updateSettings).toHaveBeenCalledWith({
      radio_audio_show_enabled: true,
      radio_audio_timetravel_enabled: false,
      radio_voice_id: "",
      radio_audio_model: "eleven_v3",
      radio_audio_langs: ["de", "en"],
      expected_updated_at: "2026-12-19T09:00:00Z",
    });

    await typeInto(w, "[data-testid=audio-voice]", "bad id!");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(w.text()).toContain("Nur Buchstaben und Ziffern sind erlaubt.");
    expect(api.updateSettings).toHaveBeenCalledTimes(1);

    await typeInto(w, "[data-testid=audio-voice]", "e2eVoice");
    await typeInto(w, "[data-testid=audio-model]", "Bad Model");
    await vi.advanceTimersByTimeAsync(800);
    expect(w.text()).toContain("Nur Kleinbuchstaben");
    await typeInto(w, "[data-testid=audio-model]", "eleven_v3");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({
        radio_voice_id: "e2eVoice",
        radio_audio_model: "eleven_v3",
        expected_updated_at: "2026-12-19T09:30:00Z",
      }),
    );
  });

  it("keeps at least one language and saves the languages in order", async () => {
    const w = await mountView();
    await w.get("[data-testid=audio-lang-de]").trigger("click");
    expect(w.get("[data-testid=audio-lang-en]").attributes("disabled")).toBeDefined();
    await w.get("[data-testid=audio-lang-en]").trigger("click");
    await w.get("[data-testid=audio-lang-de]").trigger("click");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ radio_audio_langs: ["de", "en"] }),
    );
  });

  it("shows server field errors of the settings", async () => {
    api.updateSettings.mockRejectedValueOnce(
      httpError(400, { radio_voice_id: ["Unbekannte Stimme."] }),
    );
    const w = await mountView();
    await typeInto(w, "[data-testid=audio-voice]", "abc");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(w.text()).toContain("Unbekannte Stimme.");
  });

  it("calculates a plan, confirms and shows the dry-run 409", async () => {
    api.plan.mockResolvedValue(plan());
    api.generate.mockRejectedValue(httpError(409, { code: "no_api_key", detail: "x" }));
    const w = await mountView();
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    expect(api.plan).toHaveBeenCalledWith({
      kind: undefined,
      chapter_kind: undefined,
      lang: undefined,
    });
    const result = w.get("[data-testid=audio-plan-result]");
    expect(w.get("[data-testid=audio-plan-count]").text()).toBe("1 Text");
    expect(w.get("[data-testid=audio-plan-cost]").text()).toBe("kein Preis hinterlegt");
    expect(result.text()).toContain("Station Rolle EN");
    expect(w.find("[data-testid=audio-problem-no_api_key]").text()).toContain("Trockenlauf");
    await w.get("[data-testid=audio-generate-confirm]").trigger("click");
    await flushPromises();
    expect(api.generate).toHaveBeenCalledWith("tok");
    expect(w.get("[data-testid=audio-generate-error]").text()).toContain("Trockenlauf");
    // The dry run keeps the plan visible.
    expect(w.find("[data-testid=audio-plan-result]").exists()).toBe(true);
  });

  it("blocks generating without a voice id and shows costs with a price", async () => {
    api.plan.mockResolvedValue(
      plan({
        ready: false,
        problems: ["no_voice_id"],
        estimated_cost: 0.3,
        price_per_1k_chars: 0.3,
        cached: 2,
        count: 0,
        items: [],
      }),
    );
    const w = await mountView();
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-plan-cost]").text()).toBe("etwa 0.30 USD");
    expect(w.text()).toContain("2 bereits erzeugt (Cache)");
    expect(w.text()).toContain("Nichts zu erzeugen.");
    expect(w.get("[data-testid=audio-problem-no_voice_id]").classes()).toContain("blocker");
    expect(w.get("[data-testid=audio-generate-confirm]").attributes("disabled")).toBeDefined();
  });

  it("sends the scope, drops the plan on scope change and handles plan errors", async () => {
    api.plan.mockResolvedValue(plan());
    const w = await mountView();
    const segs = w.get("[data-testid=audio-generate]").findAll(".seg");
    await segs[0].findAll("button")[1].trigger("click"); // Kapitel
    const segsAfter = w.get("[data-testid=audio-generate]").findAll(".seg");
    expect(segsAfter).toHaveLength(3);
    await segsAfter[1].findAll("button")[1].trigger("click"); // Arbeit
    await segsAfter[2].findAll("button")[2].trigger("click"); // EN
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    expect(api.plan).toHaveBeenLastCalledWith({
      kind: "chapter",
      chapter_kind: "work",
      lang: "en",
    });
    expect(w.find("[data-testid=audio-plan-result]").exists()).toBe(true);
    await segsAfter[2].findAll("button")[0].trigger("click");
    expect(w.find("[data-testid=audio-plan-result]").exists()).toBe(false);

    api.plan.mockRejectedValueOnce(httpError(500));
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-generate-error]").text()).toContain(
      "Der Plan konnte nicht berechnet werden.",
    );
  });

  it("generates and refreshes texts, clips and counters", async () => {
    api.plan.mockResolvedValue(plan({ problems: [], api_key_present: true }));
    api.generate.mockResolvedValue({ generated: [], count: 1, characters: 5, remaining: 0 });
    const w = await mountView();
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-generate-confirm]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-generate-result]").text()).toBe("1 Clip erzeugt (5 Zeichen).");
    expect(api.listSpeechTexts).toHaveBeenCalledTimes(2);
    expect(api.clips).toHaveBeenCalledTimes(2);
    expect(w.find("[data-testid=audio-plan-result]").exists()).toBe(false);
  });

  it("asks for a new plan when the run stopped at its time budget", async () => {
    api.plan.mockResolvedValue(plan({ problems: [], api_key_present: true }));
    api.generate.mockResolvedValue({ generated: [], count: 2, characters: 9, remaining: 3 });
    const w = await mountView();
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-generate-confirm]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-generate-result]").text()).toBe(
      "2 Clips erzeugt (9 Zeichen). 3 weitere Texte warten: Plan neu berechnen und bestätigen.",
    );
    expect(w.find("[data-testid=audio-plan-result]").exists()).toBe(false);
    expect(api.clips).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["plan_changed", 409, "seit dem Plan geändert"],
    ["invalid_token", 400, "Plan ist abgelaufen"],
    ["no_voice_id", 409, "Voice-ID fehlt: es wurde nichts erzeugt."],
    ["busy", 409, "Es läuft bereits eine Erzeugung."],
    ["other", 500, "Erzeugen fehlgeschlagen."],
  ])("shows the generate error %s", async (code, status, text) => {
    api.plan.mockResolvedValue(plan());
    api.generate.mockRejectedValue(httpError(status, { code }));
    const w = await mountView();
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-generate-confirm]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-generate-error]").text()).toContain(text);
    expect(w.find("[data-testid=audio-plan-result]").exists()).toBe(false);
  });

  it("reports provider errors with the clips generated before", async () => {
    api.plan.mockResolvedValue(plan());
    api.generate.mockRejectedValueOnce(
      httpError(502, { code: "provider_error", generated: [{ clip_id: 1 }, { clip_id: 2 }] }),
    );
    const w = await mountView();
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-generate-confirm]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-generate-error]").text()).toContain(
      "Davor wurden 2 Clips erzeugt.",
    );
    expect(api.clips).toHaveBeenCalledTimes(2);

    api.generate.mockRejectedValueOnce(httpError(502, { code: "provider_error" }));
    await w.get("[data-testid=audio-plan]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-generate-confirm]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=audio-generate-error]").text()).toContain(
      "Davor wurden 0 Clips erzeugt.",
    );
  });

  it("lists clips with translated labels, short hash, orphan flag and copy", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const w = await mountView();
    const rows = w.findAll("[data-testid=audio-clip]");
    expect(rows).toHaveLength(6);
    expect(rows[0].text()).toContain("Station Rolle");
    expect(rows[0].text()).toContain("0123456789...");
    expect(rows[0].text()).toContain("stability=0.5, use_speaker_boost=true");
    expect(rows[0].get("code").attributes("title")).toBe("0123456789abcdef0123");
    expect(rows[1].text()).toContain("(kein Text)");
    expect(rows[1].find("[data-testid=audio-clip-orphan]").exists()).toBe(true);
    expect(rows[2].text()).toContain("Kapitel Stelle");
    expect(rows[3].text()).toContain("Intro Arbeit");
    expect(rows[4].text()).toContain("Outro");
    expect(rows[5].text()).toContain("weird");

    await rows[0].get("button.mini").trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith("0123456789abcdef0123");
    expect(toast.notify).toHaveBeenCalledWith("Hash kopiert");
    writeText.mockRejectedValueOnce(new Error("denied"));
    await rows[0].get("button.mini").trigger("click");
    await flushPromises();
    expect(toast.notify).toHaveBeenLastCalledWith("Kopieren nicht möglich");

    const listen = rows[0].findAll("button").at(-1);
    await listen?.trigger("click");
    expect(audios[0].src).toBe("/media/audio/9.mp3");
  });

  it("cleans up orphans after a preview and reports nothing to do", async () => {
    api.cleanupPreview.mockResolvedValueOnce({ count: 0, ids: [] });
    const w = await mountView();
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Keine verwaisten Clips.");

    api.cleanupPreview.mockResolvedValueOnce({ count: 2, ids: [10, 11] });
    api.cleanup.mockResolvedValueOnce({ deleted: 2 });
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    expect(w.text()).toContain("2 verwaiste Clips samt Dateien löschen?");
    await w.get("[data-testid=audio-cleanup-confirm]").trigger("click");
    await flushPromises();
    expect(api.cleanup).toHaveBeenCalled();
    expect(toast.notify).toHaveBeenCalledWith("2 Clips gelöscht");
    expect(api.clips).toHaveBeenCalledTimes(2);

    // Cancel and errors.
    api.cleanupPreview.mockResolvedValueOnce({ count: 1, ids: [10] });
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    const cancel = w
      .get("[data-testid=audio-clips]")
      .findAll("button")
      .find((b) => b.text() === "Abbrechen");
    await cancel?.trigger("click");
    expect(w.find("[data-testid=audio-cleanup-confirm]").exists()).toBe(false);

    api.cleanupPreview.mockRejectedValueOnce(httpError(500));
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Aufräumen fehlgeschlagen.");

    api.cleanupPreview.mockResolvedValueOnce({ count: 1, ids: [10] });
    api.cleanup.mockRejectedValueOnce(httpError(500));
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-cleanup-confirm]").trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Aufräumen fehlgeschlagen.");
  });

  it("shows an empty clip list and the all-done chapter state in English", async () => {
    api.clips.mockResolvedValue([]);
    api.listSpeechTexts.mockResolvedValue([]);
    chapterList.mockResolvedValue([]);
    api.repetitions.mockResolvedValue({ lang: null, results: [] });
    const w = await mountView("en");
    expect(w.text()).toContain("No clips yet.");
    expect(w.text()).toContain("All chapter texts are complete and up to date.");
    expect(w.text()).toContain("No repetitions.");
  });

  it("survives failing repetitions, summary and refresh calls", async () => {
    api.repetitions.mockRejectedValue(httpError(500));
    const w = await mountView();
    expect(w.text()).toContain("Die Wiederholungsprüfung konnte nicht geladen werden.");
    api.summary.mockRejectedValue(httpError(500));
    api.listSpeechTexts.mockRejectedValue(httpError(500));
    api.cleanupPreview.mockResolvedValueOnce({ count: 1, ids: [10] });
    api.cleanup.mockResolvedValueOnce({ deleted: 1 });
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-cleanup-confirm]").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid=audio-clip]")).toHaveLength(6);
    expect(w.get("[data-testid=audio-counts]").text()).toContain("Verwaist");
  });

  it("shows a load error with retry", async () => {
    api.getSettings.mockRejectedValueOnce(httpError(500));
    const w = await mountView();
    expect(w.text()).toContain("Die Audio-Einstellungen konnten nicht geladen werden.");
    await w.get("button").trigger("click");
    await flushPromises();
    expect(w.find("[data-testid=audio-settings]").exists()).toBe(true);
  });

  it("adopts refreshed records unless the text has unsaved edits", async () => {
    const w = await mountView();
    await typeInto(w, "[data-testid=speech-station-role] textarea[lang=de]", "Lokal.");
    api.listSpeechTexts.mockResolvedValue([
      st(1, { text: "Server.", state: "approved", status: "approved" }),
      st(2, { lang: "en", text: "Hello", status: "approved", state: "stale" }),
    ]);
    api.cleanupPreview.mockResolvedValueOnce({ count: 1, ids: [10] });
    api.cleanup.mockResolvedValueOnce({ deleted: 1 });
    await w.get("[data-testid=audio-cleanup]").trigger("click");
    await flushPromises();
    await w.get("[data-testid=audio-cleanup-confirm]").trigger("click");
    await flushPromises();
    const de = w.get("[data-testid=speech-station-role] textarea[lang=de]")
      .element as HTMLTextAreaElement;
    expect(de.value).toBe("Lokal.");
    expect(w.get("[data-testid=speech-station-role-status-en]").attributes("data-state")).toBe(
      "stale",
    );
    expect(w.get("[data-testid=speech-station-role]").text()).toContain(
      "Nach der Abnahme geändert",
    );
  });
});
