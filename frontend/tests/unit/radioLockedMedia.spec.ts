import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import mediaEn from "@/radio/locales/media.en.json";
import { pageLines, tilePosition, tileSrcset } from "@/radio/time/mediaView";
import { KEY_REQUEST_KEY } from "@/radio/time/keyRequest";
import { isLocked, pickTiles } from "@/radio/time/tiles";
import TimeTile from "@/radio/time/TimeTile.vue";
import { useRadioSoundStore } from "@/radio/stores/sound";
import type { ChapterCertificate, ChapterMedia } from "@/radio/types";
import { MEDIA_EXTRA } from "./helpers-media";

vi.mock("@/api/client", () => ({
  fetchCv: vi.fn(),
  getStoredAccessKey: () => "",
  storeAccessKey: vi.fn(),
}));

const media = (over: Partial<ChapterMedia> & { id: number }): ChapterMedia => ({
  role: "attachment",
  kind: "document",
  url: null,
  alt_text: "Secret title",
  ...MEDIA_EXTRA,
  ...over,
});
const cert = (over: Partial<ChapterCertificate> = {}): ChapterCertificate => ({
  id: 4,
  name: "Cert",
  issuer: "I",
  issue_date: "2024-01-01",
  url: null,
  preview_url: null,
  has_file: true,
  ...over,
});

describe("locked tile choice", () => {
  it("shows a locked tile 2 without key for a document or a certificate with file", () => {
    const doc = media({ id: 2 });
    const cover = media({ id: 1, role: "cover", kind: "image", url: "/media/c.png" });
    const tiles = pickTiles([cover, doc], false);
    expect(tiles.first).toBe(cover);
    expect(tiles.second).toMatchObject({ id: 2, url: null, preview_url: null });
    expect(isLocked(tiles.second)).toBe(true);
    expect(isLocked(null)).toBe(false);
    expect(isLocked(cover)).toBe(false);
    expect(pickTiles([cover], false, [cert()]).second).toMatchObject({ id: -4, url: null });
    expect(pickTiles([cover], false, [cert({ has_file: false })]).second).toBeNull();
    expect(pickTiles([cover], false, [cert({ url: "/media/x.pdf?sig=1" })]).second).toBeNull();
    // scanned reports (attachment images) are locked too; gallery images and covers never
    expect(pickTiles([media({ id: 3, kind: "image" })], false).second).toMatchObject({ id: 3 });
    expect(pickTiles([media({ id: 3, role: "gallery", kind: "image" })], false).second).toBeNull();
    expect(pickTiles([media({ id: 3, role: "cover" })], false).second).toBeNull();
  });
});

describe("tile 2 with key", () => {
  it("prefers attachments (PDF, then scanned image) over certificates and gallery", () => {
    const url = (n: number): string => `/media/${n}.png?sig=1`;
    const cover = media({ id: 1, role: "cover", kind: "image", url: url(1) });
    const scan = media({ id: 2, kind: "image", url: url(2) });
    const gallery = media({ id: 3, role: "gallery", kind: "image", url: url(3) });
    const pdf = media({ id: 4, url: url(4) });
    const withCert = [cert({ url: "/media/c.pdf?sig=1" })];
    expect(pickTiles([cover, gallery, scan], true, withCert).second).toBe(scan);
    expect(pickTiles([cover, gallery, scan, pdf], true, withCert).second).toBe(pdf);
    expect(pickTiles([cover, gallery], true, withCert).second).toMatchObject({ id: -4 });
  });
});

describe("media view helpers", () => {
  it("builds srcset from safe variants and the original", () => {
    const item = media({
      id: 1,
      kind: "image",
      url: "/media/a.jpg",
      width: 2400,
      variants: [
        { width: 400, url: "/media/a__w400.webp" },
        { width: 800, url: "javascript:alert(1)" },
      ],
    });
    expect(tileSrcset(item)).toBe("/media/a__w400.webp 400w, /media/a.jpg 2400w");
    expect(tileSrcset({ ...item, width: null })).toBe("/media/a__w400.webp 400w");
    expect(tileSrcset({ ...item, variants: [] })).toBe("");
  });

  it("derives object-position from the focal point and clamps", () => {
    expect(tilePosition(media({ id: 1, focal_x: 0.25, focal_y: 1.4 }))).toBe("25% 100%");
    expect(tilePosition({ ...media({ id: 1 }), focal_x: undefined as unknown as number })).toBe(
      "50% 50%",
    );
  });

  it("generates stable lines from the id only", () => {
    expect(pageLines(7)).toEqual(pageLines(7));
    expect(pageLines(7)).not.toEqual(pageLines(8));
    expect(pageLines(7)).toHaveLength(11);
  });
});

describe("TimeTile locked and tune in", () => {
  let burst: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    burst = vi.fn();
    const sound = useRadioSoundStore();
    sound.burst = burst as typeof sound.burst;
  });
  afterEach(() => vi.useRealTimers());

  function mountTile(item: ChapterMedia | null, request = vi.fn()) {
    const i18n = createI18n({ legacy: false, locale: "en", messages: { en: mediaEn } });
    return mount(TimeTile, {
      props: { item, label: "Reference letter", doc: true, pdf: true, n: 2 },
      global: { plugins: [i18n], provide: { [KEY_REQUEST_KEY as symbol]: request } },
    });
  }

  it("renders a button without any document content and requests the key on click", async () => {
    const request = vi.fn();
    const w = mountTile(media({ id: 31 }), request);
    const btn = w.get("[data-testid=radio-media-locked-2]");
    expect(btn.element.tagName).toBe("BUTTON");
    expect(btn.text()).toContain("Visible with key");
    expect(btn.text()).not.toContain("Secret title");
    expect(btn.find("img").exists()).toBe(false);
    expect(btn.attributes("href")).toBeUndefined();
    await btn.trigger("click");
    expect(request).toHaveBeenCalledOnce();
  });

  it("tunes in when the locked tile gets content: grain and burst", async () => {
    const w = mountTile(media({ id: 32 }));
    expect(w.classes()).not.toContain("tuning");
    await w.setProps({ item: media({ id: 32, url: "/media/a.pdf?sig=1" }) });
    expect(w.get("[data-testid=radio-media-link-2]").classes()).toContain("tuning");
    expect(burst).toHaveBeenCalledWith(420, 0.3);
    vi.advanceTimersByTime(600);
    await w.vm.$nextTick();
    expect(w.get("[data-testid=radio-media-link-2]").classes()).not.toContain("tuning");
  });

  it("is silent with sound off and animation free under reduced motion", async () => {
    useRadioSoundStore().on = false;
    const reduce = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("matchMedia", reduce);
    const w = mountTile(media({ id: 33 }));
    await w.setProps({ item: media({ id: 33, url: "/media/a.pdf?sig=1" }) });
    expect(burst).not.toHaveBeenCalled();
    expect(w.get("[data-testid=radio-media-link-2]").classes()).not.toContain("tuning");
    vi.unstubAllGlobals();
  });

  it("does not tune in for a tile that was never locked", async () => {
    const w = mountTile(media({ id: 34, url: "/media/a.pdf?sig=1" }));
    await w.setProps({ item: media({ id: 35, url: "/media/b.pdf?sig=1" }) });
    expect(burst).not.toHaveBeenCalled();
  });

  it("shows the preview of a document with key and srcset of an image", async () => {
    const w = mountTile(
      media({ id: 36, url: "/media/a.pdf?sig=1", preview_url: "/media/p.webp?sig=1" }),
    );
    expect(w.get("[data-testid=radio-media-preview-2]").attributes("src")).toBe(
      "/media/p.webp?sig=1",
    );
    const img = mountTile(
      media({
        id: 37,
        kind: "image",
        url: "/media/a.jpg",
        fit: "contain",
        focal_x: 0,
        variants: [{ width: 400, url: "/media/a__w400.webp" }],
      }),
    ).get("img");
    expect(img.attributes("srcset")).toBe("/media/a__w400.webp 400w");
    expect(img.classes()).toContain("fit-contain");
    expect(img.attributes("style")).toContain("object-position: 0% 50%");
  });
});
