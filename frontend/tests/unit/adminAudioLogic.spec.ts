/* eslint-disable vue/one-component-per-file -- small test components for provide/inject */
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import type { SpeechText } from "@/api/admin/audio";
import type { AdminChapter } from "@/api/adminChapters";
import {
  chapterRows,
  estimateSeconds,
  formatSettings,
  pairsBySlot,
  parseLabel,
  shortHash,
  slotOf,
  warningsById,
} from "@/views/admin/audio/audioLogic";
import {
  createAdminAudioPlayer,
  provideAdminAudioPlayer,
  useAdminAudioPlayer,
} from "@/views/admin/audio/audioPlayer";

function st(id: number, over: Partial<SpeechText> = {}): SpeechText {
  return {
    id,
    kind: "station",
    chapter: null,
    chapter_title: "",
    key: "role",
    lang: "de",
    text: "Text",
    status: "draft",
    state: "draft",
    approved_at: null,
    approved_source_hash: "",
    source_hash: "",
    characters: 4,
    estimated_seconds: 0.3,
    clip: null,
    audio: { match: "none", differs: [] },
    updated_at: "2026-12-19T10:00:00Z",
    ...over,
  };
}

function chapter(id: number, over: Partial<AdminChapter> = {}): AdminChapter {
  return {
    id,
    kind: "work",
    subtype: "",
    title: `Job ${id}`,
    title_de: `Stelle ${id}`,
    short_title: "",
    short_title_de: "",
    organisation: "",
    location: "",
    start: null,
    start_precision: "year",
    end: null,
    end_precision: "year",
    summary: "",
    summary_de: "",
    details: "",
    details_de: "",
    visibility: "public",
    technology_ids: [],
    technologies: [],
    url: "",
    repo_url: "",
    show_in_pdf: true,
    order: id,
    updated_at: "",
    ...over,
  };
}

describe("audioLogic", () => {
  it("estimates the duration like the backend (15 chars/s, one decimal)", () => {
    expect(estimateSeconds(0)).toBe(0);
    expect(estimateSeconds(15)).toBe(1);
    expect(estimateSeconds(100)).toBe(6.7);
  });

  it("shortens hashes and formats settings sorted by key", () => {
    expect(shortHash("abcdef0123456789")).toBe("abcdef0123...");
    expect(shortHash("abc")).toBe("abc");
    expect(formatSettings({ style: 0, stability: 0.5, use_speaker_boost: true })).toBe(
      "stability=0.5, style=0, use_speaker_boost=true",
    );
  });

  it("groups texts by slot and language", () => {
    const texts = [
      st(1),
      st(2, { lang: "en" }),
      st(3, { kind: "chapter", chapter: 7, key: "" }),
      st(4, { kind: "outro", key: "all", lang: "en" }),
    ];
    const pairs = pairsBySlot(texts);
    expect(pairs.get("station:role")?.de?.id).toBe(1);
    expect(pairs.get("station:role")?.en?.id).toBe(2);
    expect(pairs.get("chapter:7")?.de?.id).toBe(3);
    expect(pairs.get(slotOf("outro", "all", null))?.en?.id).toBe(4);
    expect(slotOf("chapter", "", null)).toBe("chapter:");
  });

  it("collects warnings per id over reports", () => {
    const w1 = { type: "opening" as const, phrase: "a b c", other_ids: [2] };
    const w2 = { type: "sequence" as const, phrase: "a b c d", other_ids: [3] };
    const map = warningsById([
      { lang: "de", results: [{ id: 1, warnings: [w1] }] },
      { lang: "en", results: [{ id: 1, warnings: [w2] }] },
    ]);
    expect(map.get(1)).toEqual([w1, w2]);
    expect(map.get(2)).toBeUndefined();
  });

  it("lists stale and missing chapter texts (private chapters only when stale)", () => {
    const chapters = [
      chapter(1),
      chapter(2, { visibility: "private" }),
      chapter(3),
      chapter(4, { title: "", title_de: "" }),
    ];
    const texts = [
      st(10, { kind: "chapter", chapter: 1, key: "", lang: "de", state: "stale" }),
      st(11, { kind: "chapter", chapter: 1, key: "", lang: "en", text: "  " }),
      st(12, { kind: "chapter", chapter: 2, key: "", lang: "de", state: "stale" }),
      st(13, { kind: "chapter", chapter: 3, key: "", lang: "de", state: "approved" }),
      st(14, { kind: "chapter", chapter: 3, key: "", lang: "en", state: "generated" }),
      st(15),
    ];
    expect(chapterRows(chapters, texts, ["de", "en"], "de")).toEqual([
      { id: 1, title: "Stelle 1", stale: ["de"], missing: ["en"] },
      { id: 2, title: "Stelle 2", stale: ["de"], missing: [] },
      { id: 4, title: "#4", stale: [], missing: ["de", "en"] },
    ]);
    // Only enabled languages count as missing; English titles in EN.
    expect(chapterRows(chapters, texts, ["de"], "en")).toEqual([
      { id: 1, title: "Job 1", stale: ["de"], missing: [] },
      { id: 2, title: "Job 2", stale: ["de"], missing: [] },
      { id: 4, title: "#4", stale: [], missing: ["de"] },
    ]);
    expect(chapterRows([chapter(5, { title: "", title_de: "Nur DE" })], [], ["en"], "en")).toEqual([
      { id: 5, title: "Nur DE", stale: [], missing: ["en"] },
    ]);
  });

  it("parses the language-neutral labels", () => {
    expect(parseLabel("")).toEqual({ kind: "none" });
    expect(parseLabel("outro")).toEqual({ kind: "outro" });
    expect(parseLabel("outro:all")).toEqual({ kind: "outro" });
    expect(parseLabel("chapter:12")).toEqual({ kind: "chapter", id: 12 });
    expect(parseLabel("station:role")).toEqual({ kind: "station", key: "role" });
    expect(parseLabel("intro:work")).toEqual({ kind: "intro", key: "work" });
    expect(parseLabel("chapter:x")).toEqual({ kind: "raw", text: "chapter:x" });
    expect(parseLabel("station:")).toEqual({ kind: "raw", text: "station:" });
    expect(parseLabel("Kapitel 12 de")).toEqual({ kind: "raw", text: "Kapitel 12 de" });
  });
});

class FakeAudio extends EventTarget {
  src = "";
  preload = "";
  paused = true;
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }
}

describe("admin audio player", () => {
  it("creates one element lazily, toggles and resets on ended/error", async () => {
    const created: FakeAudio[] = [];
    const player = createAdminAudioPlayer(() => {
      const a = new FakeAudio();
      created.push(a);
      return a as unknown as HTMLAudioElement;
    });
    expect(created).toHaveLength(0);
    player.stop();
    expect(player.playing.value).toBeNull();

    player.toggle("/media/audio/a.mp3");
    expect(created).toHaveLength(1);
    expect(created[0].preload).toBe("none");
    expect(created[0].src).toBe("/media/audio/a.mp3");
    expect(player.playing.value).toBe("/media/audio/a.mp3");

    player.toggle("/media/audio/b.mp3");
    expect(created).toHaveLength(1);
    expect(player.playing.value).toBe("/media/audio/b.mp3");
    created[0].dispatchEvent(new Event("ended"));
    expect(player.playing.value).toBeNull();

    player.toggle("/media/audio/b.mp3");
    created[0].dispatchEvent(new Event("error"));
    expect(player.playing.value).toBeNull();

    player.toggle("/media/audio/b.mp3");
    player.toggle("/media/audio/b.mp3");
    expect(created[0].pause).toHaveBeenCalled();
    expect(created[0].src).toBe("");
    expect(player.playing.value).toBeNull();

    created[0].play.mockRejectedValueOnce(new Error("NotAllowedError"));
    player.toggle("/media/audio/c.mp3");
    await Promise.resolve();
    await Promise.resolve();
    expect(player.playing.value).toBeNull();
  });

  it("uses new Audio() by default", () => {
    const ctor = vi.fn(function (this: FakeAudio) {
      return new FakeAudio();
    });
    vi.stubGlobal("Audio", ctor);
    const player = createAdminAudioPlayer();
    player.toggle("/x.mp3");
    expect(ctor).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("shares the provided player with children and falls back to a private one", () => {
    let provided: ReturnType<typeof createAdminAudioPlayer> | null = null;
    let injected: ReturnType<typeof createAdminAudioPlayer> | null = null;
    const Child = defineComponent({
      setup() {
        injected = useAdminAudioPlayer();
        return () => h("i");
      },
    });
    const Parent = defineComponent({
      setup() {
        provided = provideAdminAudioPlayer();
        return () => h(Child);
      },
    });
    const w = mount(Parent);
    expect(injected).toBe(provided);
    w.unmount();

    let alone: ReturnType<typeof createAdminAudioPlayer> | null = null;
    mount(
      defineComponent({
        setup() {
          alone = useAdminAudioPlayer();
          return () => h("i");
        },
      }),
    );
    expect(alone).not.toBeNull();
  });
});
