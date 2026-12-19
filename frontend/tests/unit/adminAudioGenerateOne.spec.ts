import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import type { AudioPlan, SpeechText } from "@/api/admin/audio";
import chaptersDe from "@/views/admin/chapters/locales/de.json";

const api = vi.hoisted(() => ({
  listSpeechTexts: vi.fn(),
  createSpeechText: vi.fn(),
  updateSpeechText: vi.fn(),
  approve: vi.fn(),
  unapprove: vi.fn(),
  summary: vi.fn(),
  plan: vi.fn(),
  generate: vi.fn(),
}));
vi.mock("@/api/admin/audio", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  audioApi: api,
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
    text: "Bei der Firma.",
    status: "approved",
    state: "approved",
    approved_at: "2026-12-18T10:00:00Z",
    approved_source_hash: "h",
    source_hash: "h",
    characters: 14,
    estimated_seconds: 0.9,
    clip: null,
    audio: { match: "none", differs: [] },
    updated_at: "2026-12-19T10:00:00Z",
    ...over,
  };
}

function plan(over: Partial<AudioPlan> = {}): AudioPlan {
  return {
    voice_id: "voice1",
    model: "eleven_v4",
    settings: {},
    ready: true,
    problems: [],
    api_key_present: true,
    items: [],
    count: 1,
    characters: 14,
    estimated_seconds: 0.9,
    cached: 0,
    price_per_1k_chars: null,
    currency: "USD",
    estimated_cost: null,
    token: "tok",
    ...over,
  } as AudioPlan;
}

const wrappers: VueWrapper[] = [];

async function mountCard(): Promise<VueWrapper> {
  const i18n = adminI18n("de");
  i18n.global.mergeLocaleMessage("de", chaptersDe);
  const w = mount(ChapterSpeechCard, {
    props: { chapterId: 7 },
    global: { plugins: [i18n] },
  });
  wrappers.push(w);
  await flushPromises();
  return w;
}

const sel = (name: string): string => `[data-testid=speech-chapter-${name}]`;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  resetSaveStatus();
  Object.values(api).forEach((m) => m.mockReset());
  api.listSpeechTexts.mockResolvedValue([st(1)]);
  api.plan.mockResolvedValue(plan());
  api.generate.mockResolvedValue({ generated: [], count: 1, characters: 14, remaining: 0 });
});

afterEach(() => {
  while (wrappers.length) wrappers.pop()?.unmount();
  vi.useRealTimers();
});

describe("audio hint of an entry", () => {
  it.each([
    [{ match: "none", differs: [] }, "Kein Audio"],
    [{ match: "current", differs: [] }, "Audio passt"],
    [{ match: "outdated", differs: ["text", "voice"] }, "Audio veraltet: Text, Stimme geändert"],
    [{ match: "outdated", differs: [] }, "Audio veraltet"],
  ] as const)("shows %j as %s", async (audio, label) => {
    api.listSpeechTexts.mockResolvedValue([
      st(1, { audio: { match: audio.match, differs: [...audio.differs] } }),
    ]);
    const w = await mountCard();
    const badge = w.get(sel("audio-de"));
    expect(badge.text()).toBe(`Audio DE: ${label}`);
    expect(badge.attributes("data-match")).toBe(audio.match);
    expect(w.find(sel("audio-en")).exists()).toBe(false);
  });
});

describe("generate audio of one entry", () => {
  it("plans the entry, shows the cost and generates after confirmation", async () => {
    const w = await mountCard();
    await w.get(sel("generate-de")).trigger("click");
    await flushPromises();
    expect(api.plan).toHaveBeenCalledWith({ speech_text: 1 });
    const offer = w.get(sel("offer-de"));
    expect(offer.text()).toContain("14 Zeichen, etwa 0.9 s, kein Preis hinterlegt");
    expect(offer.text()).toContain("Stimme voice1, Modell eleven_v4");
    expect(w.find(sel("generate-de")).exists()).toBe(false);
    api.listSpeechTexts.mockResolvedValue([
      st(1, { state: "generated", audio: { match: "current", differs: [] } }),
    ]);
    await w.get(sel("generate-confirm-de")).trigger("click");
    await flushPromises();
    expect(api.generate).toHaveBeenCalledWith("tok");
    expect(w.find(sel("offer-de")).exists()).toBe(false);
    expect(api.listSpeechTexts).toHaveBeenCalledTimes(2);
    expect(w.get(sel("audio-de")).text()).toContain("Audio passt");
  });

  it("shows a price, problems, an empty plan and can be cancelled", async () => {
    api.plan.mockResolvedValueOnce(
      plan({ estimated_cost: 0.0042, ready: false, problems: ["no_voice_id", "no_api_key"] }),
    );
    const w = await mountCard();
    await w.get(sel("generate-de")).trigger("click");
    await flushPromises();
    const offer = w.get(sel("offer-de"));
    expect(offer.text()).toContain("etwa 0.00 USD");
    expect(offer.text()).toContain("Voice-ID fehlt");
    expect(w.get(sel("generate-confirm-de")).attributes("disabled")).toBeDefined();
    await w.get(sel("generate-cancel-de")).trigger("click");
    expect(w.find(sel("offer-de")).exists()).toBe(false);

    api.plan.mockResolvedValueOnce(plan({ count: 0, ready: false, voice_id: "" }));
    await w.get(sel("generate-de")).trigger("click");
    await flushPromises();
    expect(w.get(sel("offer-de")).text()).toContain("Nichts zu erzeugen.");
  });

  it("reports a failed plan and generation errors", async () => {
    api.plan.mockRejectedValueOnce(new Error("down"));
    const w = await mountCard();
    await w.get(sel("generate-de")).trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Der Plan konnte nicht berechnet werden.");

    const fail = (code?: string) => ({ response: { status: 409, data: code ? { code } : {} } });
    for (const [code, text, keeps] of [
      ["no_api_key", "Trockenlauf", true],
      ["busy", "Es läuft bereits eine Erzeugung", false],
      [undefined, "Erzeugen fehlgeschlagen.", false],
    ] as const) {
      api.generate.mockRejectedValueOnce(fail(code));
      if (!w.find(sel("offer-de")).exists()) {
        await w.get(sel("generate-de")).trigger("click");
        await flushPromises();
      }
      await w.get(sel("generate-confirm-de")).trigger("click");
      await flushPromises();
      expect(w.text()).toContain(text);
      expect(w.find(sel("offer-de")).exists()).toBe(keeps);
    }
  });

  it("typing drops a pending offer", async () => {
    api.updateSpeechText.mockImplementation(async (id: number, p: { text: string }) =>
      st(id, { text: p.text, status: "draft", state: "draft" }),
    );
    const w = await mountCard();
    await w.get(sel("generate-de")).trigger("click");
    await flushPromises();
    const area = w.findAll("textarea")[0];
    (area?.element as HTMLTextAreaElement).value = "Neu.";
    await area?.trigger("input");
    expect(w.find(sel("offer-de")).exists()).toBe(false);
  });
});
