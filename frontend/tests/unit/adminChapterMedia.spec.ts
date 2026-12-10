import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import en from "@/locales/en.json";
import type { ChapterMediaLink } from "@/api/adminChapters";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  upload: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/adminChapters", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  chapterMediaApi: api,
}));

import { ADMIN_EXTRA } from "./helpers-media";
import ChapterMediaSection from "@/views/admin/chapters/ChapterMediaSection.vue";
import chEn from "@/views/admin/chapters/locales/en.json";

function link(id: number, order: number, over: Partial<ChapterMediaLink> = {}): ChapterMediaLink {
  return {
    id,
    role: "gallery",
    requires_key: false,
    order,
    media: {
      id: id + 100,
      kind: "image",
      url: `/media/${id}.png?sig=x`,
      alt_text: `alt${id}`,
      ...ADMIN_EXTRA,
    },
    ...over,
  };
}

function mountSection(chapterId: number | null) {
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    messages: { en: { ...en, ...chEn } },
  });
  return mount(ChapterMediaSection, { props: { chapterId }, global: { plugins: [i18n] } });
}

describe("ChapterMediaSection", () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset());
    api.list.mockResolvedValue([link(1, 0, { role: "cover" }), link(2, 1)]);
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
  });

  it("is inactive for an unsaved chapter", async () => {
    const w = mountSection(null);
    await flushPromises();
    expect(w.find("[data-test=media-save-first]").exists()).toBe(true);
    expect(w.find("[data-test=media-drop]").exists()).toBe(false);
    expect(api.list).not.toHaveBeenCalled();
  });

  it("lists media with thumbnail and document fallback", async () => {
    api.list.mockResolvedValue([
      link(1, 0),
      link(2, 1, {
        media: { id: 9, kind: "document", url: "/media/a.pdf", alt_text: "", ...ADMIN_EXTRA },
      }),
    ]);
    const w = mountSection(5);
    await flushPromises();
    expect(api.list).toHaveBeenCalledWith(5);
    expect(w.findAll("[data-test=media-item]")).toHaveLength(2);
    expect(w.findAll("img")).toHaveLength(1);
  });

  it("shows the empty hint", async () => {
    api.list.mockResolvedValue([]);
    const w = mountSection(5);
    await flushPromises();
    expect(w.text()).toContain("No media yet.");
  });

  it("uploads picked files and drops, then reloads", async () => {
    api.upload.mockResolvedValue(link(3, 2));
    const w = mountSection(5);
    await flushPromises();
    const file = new File(["x"], "a.png", { type: "image/png" });
    const input = w.find("[data-test=media-input]");
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    await input.trigger("change");
    await flushPromises();
    expect(api.upload).toHaveBeenCalledWith(5, file);
    await w.find("[data-test=media-drop]").trigger("dragover");
    expect(w.find(".chapter-media__drop--over").exists()).toBe(true);
    await w.find("[data-test=media-drop]").trigger("drop", { dataTransfer: { files: [file] } });
    await flushPromises();
    expect(api.upload).toHaveBeenCalledTimes(2);
    expect(w.find(".chapter-media__drop--over").exists()).toBe(false);
    await w.find("[data-test=media-drop]").trigger("dragover");
    await w.find("[data-test=media-drop]").trigger("dragleave");
    expect(w.find(".chapter-media__drop--over").exists()).toBe(false);
    await w.find("[data-test=media-drop]").trigger("drop", { dataTransfer: { files: [] } });
    expect(api.upload).toHaveBeenCalledTimes(2);
  });

  it("shows an error and reloads when upload fails", async () => {
    api.upload.mockRejectedValue(new Error("boom"));
    const w = mountSection(5);
    await flushPromises();
    const input = w.find("[data-test=media-input]");
    Object.defineProperty(input.element, "files", {
      value: [new File(["x"], "a.exe")],
      configurable: true,
    });
    await input.trigger("change");
    await flushPromises();
    expect(w.find("[data-test=media-error]").exists()).toBe(true);
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("shows an error when the list cannot be loaded", async () => {
    api.list.mockRejectedValue(new Error("down"));
    const w = mountSection(5);
    await flushPromises();
    expect(w.find("[data-test=media-error]").exists()).toBe(true);
  });

  it("changes the role and reloads", async () => {
    api.update.mockResolvedValue(link(2, 1, { role: "cover" }));
    const w = mountSection(5);
    await flushPromises();
    const sel = w.findAll("[data-test=media-role]")[1];
    await sel.setValue("cover");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 2, { role: "cover" });
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("toggles key-only for one photo", async () => {
    api.update.mockResolvedValue(link(1, 0, { requires_key: true }));
    const w = mountSection(5);
    await flushPromises();
    const box = w.findAll("[data-test=media-key]")[0];
    await box.setValue(true);
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, { requires_key: true });
    expect((box.element as HTMLInputElement).checked).toBe(true);
  });

  it("saves the fit and the focal point (click on the thumbnail)", async () => {
    api.update.mockImplementation((_c: number, id: number, patch: Record<string, unknown>) =>
      Promise.resolve(
        link(id, 0, {
          media: { ...link(id, 0).media, ...(patch as object), effective_fit: "contain" },
        }),
      ),
    );
    const w = mountSection(5);
    await flushPromises();
    await w.findAll("[data-test=media-fit]")[0].setValue("contain");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, { fit: "contain" });
    const focal = w.findAll("[data-test=media-focal]")[0];
    focal.element.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 100, height: 50 }) as DOMRect;
    await focal.trigger("click", { clientX: 35, clientY: 70 });
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, { focal_x: 0.25, focal_y: 1 });
  });

  it("saves the alt text", async () => {
    api.update.mockResolvedValue(
      link(1, 0, { media: { id: 101, kind: "image", url: null, alt_text: "neu", ...ADMIN_EXTRA } }),
    );
    const w = mountSection(5);
    await flushPromises();
    await w.findAll("[data-test=media-alt]")[0].setValue("neu");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, { alt_text: "neu" });
  });

  it("edits and saves the image credit in one request (#153)", async () => {
    api.update.mockResolvedValue(
      link(1, 0, {
        media: {
          id: 101,
          kind: "image",
          url: null,
          alt_text: "",
          ...ADMIN_EXTRA,
          license: "other",
          credit_author: "A",
          credit_source_url: "https://a.example/",
          license_name: "L",
          license_url: "https://a.example/l",
          credit_modified: true,
        },
      }),
    );
    const w = mountSection(5);
    await flushPromises();
    const details = w.findAll("[data-test=media-credit]")[0]!;
    expect(details.text()).toContain("Own image");
    expect(details.find("form").exists()).toBe(false);
    (details.element as HTMLDetailsElement).open = true;
    await details.trigger("toggle");
    expect(details.find("[data-test=credit-author]").exists()).toBe(false);
    await details.get("[data-test=credit-license]").setValue("other");
    await details.get("[data-test=credit-author]").setValue("A");
    await details.get("[data-test=credit-source]").setValue("https://a.example/");
    await details.get("[data-test=credit-license-name]").setValue("L");
    await details.get("[data-test=credit-license-url]").setValue("https://a.example/l");
    await details.get("[data-test=credit-modified]").setValue(true);
    await details.get("form").trigger("submit");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, {
      license: "other",
      credit_author: "A",
      credit_source_url: "https://a.example/",
      license_name: "L",
      license_url: "https://a.example/l",
      credit_modified: true,
    });
    expect(details.text()).toContain("Other");
    // closing keeps the draft; documents have no credit form
    (details.element as HTMLDetailsElement).open = false;
    await details.trigger("toggle");
    expect(details.find("form").exists()).toBe(true);
  });

  it("moves an item down and rewrites the order", async () => {
    api.update.mockResolvedValue(link(1, 0));
    const w = mountSection(5);
    await flushPromises();
    expect(w.findAll("[data-test=media-up]")[0].attributes("disabled")).toBeDefined();
    expect(w.findAll("[data-test=media-down]")[1].attributes("disabled")).toBeDefined();
    await w.findAll("[data-test=media-down]")[0].trigger("click");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 2, { order: 0 });
    expect(api.update).toHaveBeenCalledWith(5, 1, { order: 1 });
  });

  it("moves an item up and skips unchanged orders", async () => {
    api.list.mockResolvedValue([link(1, 0), link(2, 1), link(3, 2)]);
    api.update.mockResolvedValue(link(1, 0));
    const w = mountSection(5);
    await flushPromises();
    await w.findAll("[data-test=media-up]")[1].trigger("click");
    await flushPromises();
    expect(api.update).toHaveBeenCalledTimes(2);
  });

  it("removes only after confirmation", async () => {
    api.remove.mockResolvedValue(undefined);
    const w = mountSection(5);
    await flushPromises();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => false),
    );
    await w.findAll("[data-test=media-remove]")[0].trigger("click");
    expect(api.remove).not.toHaveBeenCalled();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    await w.findAll("[data-test=media-remove]")[0].trigger("click");
    await flushPromises();
    expect(api.remove).toHaveBeenCalledWith(5, 1);
  });

  it("reloads when the chapter id changes", async () => {
    const w = mountSection(null);
    await flushPromises();
    await w.setProps({ chapterId: 7 });
    await flushPromises();
    expect(api.list).toHaveBeenCalledWith(7);
    await w.setProps({ chapterId: null });
    await flushPromises();
    expect(w.find("[data-test=media-save-first]").exists()).toBe(true);
  });
});
