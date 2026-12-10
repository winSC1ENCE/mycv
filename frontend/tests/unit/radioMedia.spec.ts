import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import fixture from "@/radio/fixtures/chapters.json";
import { groupMedia, isSafeBlur, isSafeMediaUrl } from "@/radio/media";
import { clockKeyDelta, stepIndex } from "@/radio/timeline";
import mediaDe from "@/radio/locales/media.de.json";
import mediaEn from "@/radio/locales/media.en.json";
import type { ChapterMedia } from "@/radio/types";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({
  fetchCv: () => fetchCvMock(),
  getStoredAccessKey: () => "",
  storeAccessKey: vi.fn(),
}));

import { MEDIA_EXTRA } from "./helpers-media";
import { useRadioChaptersStore } from "@/radio/stores/chapters";

function m(over: Partial<ChapterMedia> & { id: number }): ChapterMedia {
  return {
    role: "gallery",
    kind: "image",
    url: `https://media.example/${over.id}.jpg`,
    alt_text: `alt ${over.id}`,
    ...MEDIA_EXTRA,
    ...over,
  };
}

describe("media logic", () => {
  it("accepts only http(s) and root-relative URLs", () => {
    expect(isSafeMediaUrl("https://a.example/x.jpg")).toBe(true);
    expect(isSafeMediaUrl("/media/x.jpg")).toBe(true);
    expect(isSafeMediaUrl("//evil.example/x")).toBe(false);
    expect(isSafeMediaUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMediaUrl(null)).toBe(false);
  });

  it("accepts only a short base64 WebP data URI as blurred placeholder (#147)", () => {
    expect(isSafeBlur("data:image/webp;base64,UklGRg==")).toBe(true);
    expect(isSafeBlur("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isSafeBlur("data:image/webp;base64,<script>")).toBe(false);
    expect(isSafeBlur("/media/x.webp")).toBe(false);
    expect(isSafeBlur(`data:image/webp;base64,${"A".repeat(8000)}`)).toBe(false);
    expect(isSafeBlur(null)).toBe(false);
    expect(isSafeBlur(undefined)).toBe(false);
  });

  it("groups by role and counts media without usable URL", () => {
    const g = groupMedia([
      m({ id: 1, role: "cover" }),
      m({ id: 2, role: "cover" }),
      m({ id: 3, role: "gallery" }),
      m({ id: 4, role: "attachment", kind: "document" }),
      m({ id: 5, role: "gallery", url: null }),
      m({ id: 6, role: "cover", url: "javascript:x" }),
    ]);
    expect(g.cover?.id).toBe(1);
    expect(g.gallery.map((i) => i.id)).toEqual([2, 3]);
    expect(g.attachments.map((i) => i.id)).toEqual([4]);
    expect(g.hidden).toBe(2);
  });

  it("maps clock keys and clamps steps", () => {
    expect(clockKeyDelta("ArrowDown")).toBe(1);
    expect(clockKeyDelta("ArrowUp")).toBe(-1);
    expect(clockKeyDelta("PageDown")).toBe(5);
    expect(clockKeyDelta("PageUp")).toBe(-5);
    expect(clockKeyDelta("x")).toBeNull();
    expect(stepIndex(0, 1, 0)).toBeNull();
    expect(stepIndex(3, 5, 6)).toBe(5);
    expect(stepIndex(1, -5, 6)).toBe(0);
    expect(stepIndex(-1, 1, 6)).toBe(0);
    expect(stepIndex(-1, -1, 6)).toBe(0);
    expect(stepIndex(-1, 5, 6)).toBe(4);
  });

  it("has the same media keys in DE and EN", () => {
    expect(Object.keys(mediaDe.radiomedia.media)).toEqual(Object.keys(mediaEn.radiomedia.media));
    expect(Object.keys(mediaDe.radiomedia.end)).toEqual(Object.keys(mediaEn.radiomedia.end));
    expect(Object.keys(mediaDe.radiomedia.clock)).toEqual(Object.keys(mediaEn.radiomedia.clock));
  });
});

describe("chapters store media reload", () => {
  beforeEach(() => {
    fetchCvMock.mockReset();
    setActivePinia(createPinia());
  });

  it("reloads silently once, shares concurrent calls and survives errors", async () => {
    const store = useRadioChaptersStore();
    fetchCvMock.mockResolvedValue({ ...fixture.person, access_granted: false, chapters: [] });
    const a = store.reloadForMedia();
    const b = store.reloadForMedia();
    await Promise.all([a, b]);
    expect(fetchCvMock).toHaveBeenCalledTimes(1);
    expect(store.loading).toBe(false);
    await store.reloadForMedia();
    expect(fetchCvMock).toHaveBeenCalledTimes(1);
    // load() re-arms the one-shot reload
    await store.load();
    fetchCvMock.mockRejectedValue(new Error("x"));
    await store.reloadForMedia();
    expect(store.error).toBeNull();
    expect(fetchCvMock).toHaveBeenCalledTimes(3);
  });
});
