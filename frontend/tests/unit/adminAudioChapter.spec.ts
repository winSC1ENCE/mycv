import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import type { SpeechText } from "@/api/admin/audio";
import chaptersDe from "@/views/admin/chapters/locales/de.json";

const api = vi.hoisted(() => ({
  listSpeechTexts: vi.fn(),
  createSpeechText: vi.fn(),
  updateSpeechText: vi.fn(),
  approve: vi.fn(),
  unapprove: vi.fn(),
  summary: vi.fn(),
}));
vi.mock("@/api/admin/audio", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  audioApi: api,
}));

const overview = vi.hoisted(() => ({
  chapters: vi.fn(),
  technologies: vi.fn(),
  applications: vi.fn(),
  certificates: vi.fn(),
  orphanCertificates: vi.fn(),
  accessKeys: vi.fn(),
  assignCertificate: vi.fn(),
}));
vi.mock("@/api/admin/overview", () => ({ overviewApi: overview }));
vi.mock("@/api/admin", () => ({
  cvApi: { pdf: vi.fn(), certificatesPdf: vi.fn(), pdfOptions: vi.fn(async () => null) },
}));

import ChapterSpeechCard from "@/views/admin/chapters/ChapterSpeechCard.vue";

function st(id: number, over: Partial<SpeechText> = {}): SpeechText {
  return {
    id,
    kind: "chapter",
    chapter: 7,
    chapter_title: "Stelle",
    key: "",
    lang: "de",
    text: "Bei der Firma lernte ich viel.",
    status: "approved",
    state: "stale",
    approved_at: "2026-12-18T10:00:00Z",
    approved_source_hash: "old",
    source_hash: "new",
    characters: 30,
    estimated_seconds: 2,
    clip: null,
    audio: { match: "none", differs: [] },
    updated_at: "2026-12-19T10:00:00Z",
    ...over,
  };
}

const wrappers: VueWrapper[] = [];

function i18nWithChapters() {
  const i18n = adminI18n("de");
  i18n.global.mergeLocaleMessage("de", chaptersDe);
  return i18n;
}

async function mountCard(props: { chapterId: number; revision?: string }) {
  const w = mount(ChapterSpeechCard, {
    props,
    global: { plugins: [i18nWithChapters()] },
  });
  wrappers.push(w);
  await flushPromises();
  return w;
}

async function typeInto(w: VueWrapper, selector: string, value: string) {
  const el = w.get(selector);
  (el.element as HTMLTextAreaElement).value = value;
  await el.trigger("input");
}

describe("ChapterSpeechCard", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetSaveStatus();
    Object.values(api).forEach((m) => m.mockReset());
    api.listSpeechTexts.mockResolvedValue([st(1)]);
    api.createSpeechText.mockImplementation(async (p: Partial<SpeechText>) =>
      st(2, { ...p, status: "draft", state: "draft" }),
    );
    api.approve.mockImplementation(async (id: number) =>
      st(id, { state: "approved", approved_source_hash: "new" }),
    );
  });
  afterEach(() => {
    while (wrappers.length) wrappers.pop()?.unmount();
    vi.useRealTimers();
  });

  it("loads the texts of the chapter and shows the stale hint", async () => {
    const w = await mountCard({ chapterId: 7 });
    expect(api.listSpeechTexts).toHaveBeenCalledWith({ kind: "chapter", chapter: 7 });
    expect(w.find("h2").text()).toBe("Sprechtext");
    expect(w.get("[data-testid=speech-chapter-status-de]").text()).toContain("Veraltet");
    expect(w.get("[data-testid=speech-chapter-stale-de]").text()).toContain(
      "Kapitel nach der Abnahme geändert",
    );
    expect(w.get("[data-testid=speech-chapter-status-en]").text()).toContain("Fehlt");
    expect(w.text()).toContain("30 Zeichen, etwa 2 s");
  });

  it("re-approves a stale text", async () => {
    const w = await mountCard({ chapterId: 7 });
    await w.get("[data-testid=speech-chapter-approve-de]").trigger("click");
    await flushPromises();
    expect(api.approve).toHaveBeenCalledWith(1, "2026-12-19T10:00:00Z");
    expect(w.get("[data-testid=speech-chapter-status-de]").text()).toContain("Abgenommen");
    expect(w.find("[data-testid=speech-chapter-stale-de]").exists()).toBe(false);
  });

  it("creates the text of a language on the first typing (POST with chapter)", async () => {
    const w = await mountCard({ chapterId: 7 });
    expect(w.get("[data-testid=speech-chapter-approve-en]").attributes("disabled")).toBeDefined();
    await typeInto(w, "textarea[lang=en]", "At the company I learned a lot.");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.createSpeechText).toHaveBeenCalledWith({
      kind: "chapter",
      chapter: 7,
      key: "",
      lang: "en",
      text: "At the company I learned a lot.",
    });
    expect(w.get("[data-testid=speech-chapter-status-en]").text()).toContain("Entwurf");
  });

  it("refreshes the states when the chapter was saved, reloads on a new id", async () => {
    const w = await mountCard({ chapterId: 7, revision: "r1" });
    api.listSpeechTexts.mockResolvedValue([st(1, { state: "approved" })]);
    await w.setProps({ revision: "r1" });
    await flushPromises();
    expect(api.listSpeechTexts).toHaveBeenCalledTimes(1);
    await w.setProps({ revision: "r2" });
    await flushPromises();
    expect(api.listSpeechTexts).toHaveBeenCalledTimes(2);
    expect(w.get("[data-testid=speech-chapter-status-de]").text()).toContain("Abgenommen");

    // A failing refresh keeps the shown state.
    api.listSpeechTexts.mockRejectedValueOnce(new Error("down"));
    await w.setProps({ revision: "r3" });
    await flushPromises();
    expect(w.get("[data-testid=speech-chapter-status-de]").text()).toContain("Abgenommen");

    api.listSpeechTexts.mockResolvedValue([]);
    await w.setProps({ chapterId: 8 });
    await flushPromises();
    expect(api.listSpeechTexts).toHaveBeenLastCalledWith({ kind: "chapter", chapter: 8 });
    expect(w.get("[data-testid=speech-chapter-status-de]").text()).toContain("Fehlt");
  });

  it("shows a load error with retry", async () => {
    api.listSpeechTexts.mockRejectedValueOnce(new Error("down"));
    const w = await mountCard({ chapterId: 7 });
    expect(w.text()).toContain("Der Sprechtext konnte nicht geladen werden.");
    await w.get("button").trigger("click");
    await flushPromises();
    expect(w.find("[data-testid=speech-chapter]").exists()).toBe(true);
  });
});

describe("overview audio hints", () => {
  beforeEach(() => {
    overview.chapters.mockResolvedValue([]);
    overview.technologies.mockResolvedValue([{ id: 1, show_in_radio: true }]);
    overview.applications.mockResolvedValue([]);
    overview.certificates.mockResolvedValue([]);
    overview.orphanCertificates.mockResolvedValue([]);
    overview.accessKeys.mockResolvedValue([]);
  });
  afterEach(() => {
    while (wrappers.length) wrappers.pop()?.unmount();
  });

  async function mountOverview() {
    const { default: AdminOverviewView } =
      await import("@/views/admin/overview/AdminOverviewView.vue");
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        "admin-overview",
        "admin-chapters",
        "admin-stack",
        "admin-applications",
        "admin-access",
        "admin-design",
        "admin-audio",
      ].map((name) => ({
        name,
        path: `/${name}`,
        component: { template: "<div />" },
      })),
    });
    const w = mount(AdminOverviewView, { global: { plugins: [adminI18n("de"), router] } });
    wrappers.push(w);
    await flushPromises();
    return w;
  }

  it("shows stale and draft counts only when above zero", async () => {
    api.summary.mockResolvedValueOnce({
      show: true,
      timetravel: true,
      langs: ["de"],
      counts: { draft: 3, approved: 0, generated: 0, stale: 1 },
      missing: 0,
      clips: 0,
      orphan_clips: 0,
    });
    let w = await mountOverview();
    expect(w.get("[data-testid=notice-audio-stale]").text()).toContain("1 Sprechtext bleibt stumm");
    expect(w.get("[data-testid=notice-audio-stale]").attributes("href")).toBe("/admin-audio");
    expect(w.get("[data-testid=notice-audio-draft]").text()).toContain(
      "3 Sprechtexte noch nicht abgenommen",
    );

    api.summary.mockResolvedValueOnce({
      show: true,
      timetravel: true,
      langs: ["de"],
      counts: { draft: 0, approved: 1, generated: 0, stale: 0 },
      missing: 0,
      clips: 0,
      orphan_clips: 0,
    });
    w = await mountOverview();
    expect(w.find("[data-testid=notice-audio-stale]").exists()).toBe(false);
    expect(w.find("[data-testid=notice-audio-draft]").exists()).toBe(false);

    api.summary.mockRejectedValueOnce(new Error("no audio yet"));
    w = await mountOverview();
    expect(w.find("[data-testid=notice-ok]").exists()).toBe(true);
  });
});
