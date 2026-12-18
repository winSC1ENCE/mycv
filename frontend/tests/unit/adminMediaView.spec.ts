import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import de from "@/views/admin/media/locales/de.json";
import en from "@/views/admin/media/locales/en.json";

const api = vi.hoisted(() => ({
  listMedia: vi.fn(),
  getMedia: vi.fn(),
  patchMedia: vi.fn(),
  deleteMedia: vi.fn(),
  restoreMedia: vi.fn(),
  fetchMediaFile: vi.fn(),
}));
vi.mock("@/api/admin/media", () => api);
vi.mock("@/components/admin/FileUpload.vue", () => ({
  default: { template: "<div class='file-upload-stub' />" },
}));

import AdminMediaView from "@/views/admin/media/AdminMediaView.vue";
import { useUndoToast } from "@/composables/useUndoToast";

function asset(id: number, over: Record<string, unknown> = {}) {
  return {
    id,
    url: `/m/${id}.png`,
    kind: "image",
    alt_text: `Bild ${id}`,
    order: 0,
    is_published: true,
    fit: "auto",
    focal_x: 0.5,
    focal_y: 0.5,
    width: 400,
    height: 300,
    license: "own",
    credit_author: "",
    credit_source_url: "",
    license_name: "",
    license_url: "",
    credit_modified: false,
    usage: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

const LIST = [
  asset(1, { usage: [{ type: "chapter", id: 7, label: "Kapitel A" }] }),
  asset(2, { kind: "document", alt_text: "Zeugnis", url: "/m/2.pdf" }),
  asset(3, { alt_text: "" }),
];

async function mountView(path = "/admin/medien") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/admin/medien", name: "admin-media", component: { template: "<div/>" } },
      { path: "/admin/kapitel/:id", name: "admin-chapter", component: { template: "<div/>" } },
      { path: "/admin/kapitel", name: "admin-chapters", component: { template: "<div/>" } },
      { path: "/admin/person", name: "admin-person", component: { template: "<div/>" } },
    ],
  });
  await router.push(path);
  const i18n = adminI18n();
  i18n.global.mergeLocaleMessage("de", de);
  i18n.global.mergeLocaleMessage("en", en);
  const w = mount(AdminMediaView, { global: { plugins: [i18n, router] } });
  await flushPromises();
  return { w, router };
}

describe("AdminMediaView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listMedia.mockResolvedValue(LIST.map((m) => ({ ...m })));
    api.patchMedia.mockImplementation(async (_id: number, p: unknown) => p);
    api.fetchMediaFile.mockResolvedValue(new Blob(["x"]));
  });

  it("lists all media with badges", async () => {
    const { w } = await mountView();
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(3);
    expect(w.get("[data-testid=media-count]").text()).toContain("3 von 3");
    expect(w.text()).toContain("Unbenutzt");
    expect(w.text()).toContain("Ohne Alt-Text");
  });

  it("filters by kind, unused and search", async () => {
    const { w } = await mountView();
    const docBtn = w.findAll(".seg button").find((b) => b.text() === "Dokumente");
    await docBtn!.trigger("click");
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(1);
    await w.findAll(".seg button")[0].trigger("click");
    await w.get("[data-testid=filter-unused]").trigger("click");
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(2);
    await w.get("[data-testid=media-search]").setValue("zeugnis");
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(1);
    await w.get("[data-testid=media-search]").setValue("kapitel a");
    expect(w.find("[data-testid=media-empty]").exists()).toBe(true);
  });

  it("opens the detail from the ?id= deep link and shows usage links", async () => {
    const { w } = await mountView("/admin/medien?id=1");
    expect(w.find("[data-testid=media-detail]").exists()).toBe(true);
    const link = w.get("[data-testid=media-usage] a");
    expect(link.text()).toBe("Kapitel A");
    expect(link.attributes("href")).toBe("/admin/kapitel/7");
    expect(w.find("[data-testid=media-tile]").exists()).toBe(true);
  });

  it("selecting a card sets the id; close removes it", async () => {
    const { w, router } = await mountView();
    await w.findAll("[data-testid=media-card]")[1].trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.id).toBe("2");
    await w.get("[data-testid=media-close]").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.id).toBeUndefined();
  });

  it("fetches a deep-linked asset that is not in the list", async () => {
    api.getMedia.mockResolvedValue(asset(99));
    const { w } = await mountView("/admin/medien?id=99");
    expect(api.getMedia).toHaveBeenCalledWith(99);
    expect(w.find("[data-testid=media-detail]").exists()).toBe(true);
  });

  it("drops an unknown deep link", async () => {
    api.getMedia.mockRejectedValue(new Error("404"));
    const { w, router } = await mountView("/admin/medien?id=99");
    expect(router.currentRoute.value.query.id).toBeUndefined();
    expect(w.find("[data-testid=media-detail]").exists()).toBe(false);
  });

  it("autosaves alt text after 700 ms", async () => {
    vi.useFakeTimers();
    try {
      const { w } = await mountView("/admin/medien?id=3");
      await w.get("[data-testid=media-alt]").setValue("Neu");
      await vi.advanceTimersByTimeAsync(800);
      expect(api.patchMedia).toHaveBeenCalledTimes(1);
      const [id, body] = api.patchMedia.mock.calls[0];
      expect(id).toBe(3);
      expect(body.alt_text).toBe("Neu");
      expect(body.license).toBe("own");
      await flushPromises();
      expect(w.text()).not.toContain("Ohne Alt-Text");
    } finally {
      vi.useRealTimers();
    }
  });

  it("validates the credit and withholds incomplete credit from the save", async () => {
    vi.useFakeTimers();
    try {
      const { w } = await mountView("/admin/medien?id=3");
      await w.get("[data-testid=media-license]").setValue("cc-by-4.0");
      expect(w.findAll(".error")).toHaveLength(2);
      expect(w.find("[data-testid=media-unsaved]").exists()).toBe(true);
      await vi.advanceTimersByTimeAsync(800);
      expect(api.patchMedia.mock.calls[0][1].license).toBeUndefined();
      await w.get("[data-testid=media-author]").setValue("Jane");
      await w.get("[data-testid=media-source]").setValue("https://example.org/x");
      await vi.advanceTimersByTimeAsync(800);
      const last = api.patchMedia.mock.calls.at(-1)![1];
      expect(last.license).toBe("cc-by-4.0");
      expect(last.credit_author).toBe("Jane");
    } finally {
      vi.useRealTimers();
    }
  });

  it("clicking the focal picker sets focal point and updates the tile", async () => {
    vi.useFakeTimers();
    try {
      const { w } = await mountView("/admin/medien?id=3");
      const box = w.get("[data-testid=focal-picker]");
      vi.spyOn(box.element, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 200,
        height: 100,
        right: 200,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      await box.trigger("click", { clientX: 50, clientY: 25 });
      expect(w.get("[data-testid=media-tile] img").attributes("style")).toContain("25% 25%");
      await box.trigger("keydown", { key: "ArrowRight" });
      expect(w.get("[data-testid=media-tile] img").attributes("style")).toContain("30% 25%");
      await vi.advanceTimersByTimeAsync(800);
      expect(api.patchMedia.mock.calls[0][1].focal_x).toBe(0.3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("blocks deleting a file that is in use", async () => {
    const { w } = await mountView("/admin/medien?id=1");
    await w.get("[data-testid=media-delete]").trigger("click");
    expect(api.deleteMedia).not.toHaveBeenCalled();
    expect(w.get("[data-testid=media-delete-error]").text()).toContain("Nicht loeschbar");
  });

  it("shows the server message when the backend protects the file", async () => {
    api.deleteMedia.mockRejectedValue({ response: { status: 409 } });
    const { w } = await mountView("/admin/medien?id=3");
    await w.get("[data-testid=media-delete]").trigger("click");
    await flushPromises();
    expect(w.get("[data-testid=media-delete-error]").text()).toContain("Nicht loeschbar");
  });

  it("deletes with undo and restores", async () => {
    api.deleteMedia.mockResolvedValue(undefined);
    api.restoreMedia.mockResolvedValue({ id: 50 });
    api.getMedia.mockResolvedValue(asset(50));
    const { w, router } = await mountView("/admin/medien?id=3");
    await w.get("[data-testid=media-delete]").trigger("click");
    await flushPromises();
    expect(api.deleteMedia).toHaveBeenCalledWith(3);
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(2);
    const toast = useUndoToast();
    expect(toast.canUndo.value).toBe(true);
    await toast.undo();
    await flushPromises();
    expect(api.restoreMedia).toHaveBeenCalledWith(expect.anything(), expect.any(Blob));
    expect(router.currentRoute.value.query.id).toBe("50");
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(3);
  });

  it("shows an error with retry when loading fails", async () => {
    api.listMedia.mockRejectedValueOnce(new Error("x"));
    const { w } = await mountView();
    expect(w.text()).toContain("konnten nicht geladen");
    await w.get(".err button").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid=media-card]")).toHaveLength(3);
  });
});
