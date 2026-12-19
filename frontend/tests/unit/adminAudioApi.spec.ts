import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, patch, del, post } = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  post: vi.fn(),
}));
vi.mock("@/api/http", () => ({ http: { get, patch, delete: del, post } }));

import {
  CHARS_PER_SECOND,
  DEFAULT_AUDIO_MODEL,
  INTRO_KEYS,
  SPEECH_TEXT_MAX_CHARS,
  STATION_KEYS,
  audioApi,
  audioErrorCode,
  audioErrorStatus,
} from "@/api/admin/audio";

describe("audioApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue({ data: [] });
    post.mockResolvedValue({ data: { id: 1 } });
    patch.mockResolvedValue({ data: { id: 1 } });
    del.mockResolvedValue({});
  });

  it("lists speech texts with only the given filters as params", async () => {
    await audioApi.listSpeechTexts();
    expect(get).toHaveBeenLastCalledWith("/admin/speech-texts/", { params: {} });
    await audioApi.listSpeechTexts({ kind: "chapter", chapter: 12, lang: "de", key: "" });
    expect(get).toHaveBeenLastCalledWith("/admin/speech-texts/", {
      params: { kind: "chapter", chapter: "12", lang: "de" },
    });
    await audioApi.listSpeechTexts({ status: "approved", key: "role" });
    expect(get).toHaveBeenLastCalledWith("/admin/speech-texts/", {
      params: { status: "approved", key: "role" },
    });
  });

  it("reads, creates, patches and deletes one text", async () => {
    get.mockResolvedValue({ data: { id: 4 } });
    expect(await audioApi.getSpeechText(4)).toEqual({ id: 4 });
    expect(get).toHaveBeenLastCalledWith("/admin/speech-texts/4/");

    await audioApi.createSpeechText({ kind: "station", key: "role", lang: "en", text: "Hi" });
    expect(post).toHaveBeenLastCalledWith("/admin/speech-texts/", {
      kind: "station",
      key: "role",
      lang: "en",
      text: "Hi",
    });

    await audioApi.updateSpeechText(4, { text: "x", expected_updated_at: "t1" });
    expect(patch).toHaveBeenLastCalledWith("/admin/speech-texts/4/", {
      text: "x",
      expected_updated_at: "t1",
    });

    await audioApi.deleteSpeechText(4);
    expect(del).toHaveBeenLastCalledWith("/admin/speech-texts/4/");
  });

  it("approves with an optional version token and unapproves", async () => {
    await audioApi.approve(3, "t2");
    expect(post).toHaveBeenLastCalledWith("/admin/speech-texts/3/approve/", {
      expected_updated_at: "t2",
    });
    await audioApi.approve(3);
    expect(post).toHaveBeenLastCalledWith("/admin/speech-texts/3/approve/", {});
    await audioApi.unapprove(3);
    expect(post).toHaveBeenLastCalledWith("/admin/speech-texts/3/unapprove/", {});
  });

  it("reads repetitions for one or both languages", async () => {
    get.mockResolvedValue({ data: { lang: null, results: [] } });
    expect(await audioApi.repetitions()).toEqual({ lang: null, results: [] });
    expect(get).toHaveBeenLastCalledWith("/admin/speech-texts/repetitions/", { params: {} });
    await audioApi.repetitions("en");
    expect(get).toHaveBeenLastCalledWith("/admin/speech-texts/repetitions/", {
      params: { lang: "en" },
    });
  });

  it("reads and patches the settings, reads the summary", async () => {
    get.mockResolvedValue({ data: { radio_audio_enabled: true } });
    expect(await audioApi.getSettings()).toEqual({ radio_audio_enabled: true });
    expect(get).toHaveBeenLastCalledWith("/admin/audio/settings/");
    await audioApi.updateSettings({ radio_voice_id: "abc", expected_updated_at: "t" });
    expect(patch).toHaveBeenLastCalledWith("/admin/audio/settings/", {
      radio_voice_id: "abc",
      expected_updated_at: "t",
    });
    await audioApi.summary();
    expect(get).toHaveBeenLastCalledWith("/admin/audio/summary/");
  });

  it("plans with the scope and generates with the token and a long timeout", async () => {
    get.mockResolvedValue({ data: { token: "tok" } });
    expect(await audioApi.plan()).toEqual({ token: "tok" });
    expect(get).toHaveBeenLastCalledWith("/admin/audio/plan/", { params: {} });
    await audioApi.plan({ kind: "chapter", chapter_kind: "work", lang: "de" });
    expect(get).toHaveBeenLastCalledWith("/admin/audio/plan/", {
      params: { kind: "chapter", chapter_kind: "work", lang: "de" },
    });
    const result = { count: 1, characters: 9, generated: [], remaining: 0 };
    post.mockResolvedValue({ data: result });
    expect(await audioApi.generate("tok")).toEqual(result);
    expect(post).toHaveBeenLastCalledWith(
      "/admin/audio/generate/",
      { token: "tok" },
      { timeout: 120_000 },
    );
  });

  it("lists clips and previews and runs the cleanup", async () => {
    await audioApi.clips();
    expect(get).toHaveBeenLastCalledWith("/admin/audio/clips/");
    get.mockResolvedValue({ data: { count: 2, ids: [1, 2] } });
    expect(await audioApi.cleanupPreview()).toEqual({ count: 2, ids: [1, 2] });
    expect(get).toHaveBeenLastCalledWith("/admin/audio/cleanup/");
    post.mockResolvedValue({ data: { deleted: 2 } });
    expect(await audioApi.cleanup()).toEqual({ deleted: 2 });
    expect(post).toHaveBeenLastCalledWith("/admin/audio/cleanup/", {});
  });
});

describe("audio error helpers and constants", () => {
  it("reads code and status of axios errors", () => {
    const err = { response: { status: 409, data: { code: "no_api_key", detail: "x" } } };
    expect(audioErrorCode(err)).toBe("no_api_key");
    expect(audioErrorStatus(err)).toBe(409);
    expect(audioErrorCode({ response: { data: { code: 5 } } })).toBeNull();
    expect(audioErrorCode({ response: { data: "text" } })).toBeNull();
    expect(audioErrorCode(new Error("x"))).toBeNull();
    expect(audioErrorCode(null)).toBeNull();
    expect(audioErrorStatus({ response: {} })).toBeNull();
    expect(audioErrorStatus(undefined)).toBeNull();
  });

  it("mirrors the backend constants", () => {
    expect(STATION_KEYS).toEqual(["role", "stack", "exp", "edu", "lang", "contact"]);
    expect(INTRO_KEYS).toEqual(["all", "work", "education", "hobby", "project", "milestone"]);
    expect(SPEECH_TEXT_MAX_CHARS).toBe(2000);
    expect(CHARS_PER_SECOND).toBe(15);
    expect(DEFAULT_AUDIO_MODEL).toBe("eleven_multilingual_v2");
  });
});
