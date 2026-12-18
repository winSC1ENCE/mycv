import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";
import type { ChapterMediaLink } from "@/api/adminChapters";
import { ADMIN_EXTRA } from "./helpers-media";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  upload: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  link: vi.fn(),
  library: vi.fn(),
}));
vi.mock("@/api/admin/chapters", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  chapterMediaApi: {
    list: api.list,
    upload: api.upload,
    update: api.update,
    remove: api.remove,
  },
  linkMedia: api.link,
  listLibrary: api.library,
}));

import ChapterMediaSection from "@/views/admin/chapters/ChapterMediaSection.vue";
import { registerChapterLocales } from "@/views/admin/chapters/registerLocales";
void registerChapterLocales;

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

async function mountSection(chapterId: number | null) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/admin/medien", component: { template: "<div />" } },
    ],
  });
  await router.push("/");
  const w = mount(
    {
      components: { ChapterMediaSection },
      props: ["chapterId"],
      template: "<ChapterMediaSection :chapter-id='chapterId' />",
      setup() {
        registerChapterLocales();
      },
    },
    { props: { chapterId }, global: { plugins: [adminI18n("en"), router] } },
  );
  await flushPromises();
  return w;
}

describe("ChapterMediaSection", () => {
  beforeEach(() => {
    vi.useRealTimers();
    resetSaveStatus();
    Object.values(api).forEach((f) => f.mockReset());
    api.list.mockResolvedValue([link(1, 0, { role: "cover" }), link(2, 1)]);
    api.library.mockResolvedValue([]);
    useUndoToast().dismiss();
  });

  it("is inactive for an unsaved chapter", async () => {
    const w = await mountSection(null);
    expect(w.find("[data-testid=media-save-first]").exists()).toBe(true);
    expect(w.find("[data-testid=media-drop]").exists()).toBe(false);
    expect(api.list).not.toHaveBeenCalled();
  });

  it("lists media with a link to the library and no alt, licence or focal editing", async () => {
    const w = await mountSection(5);
    const items = w.findAll("[data-testid=media-item]");
    expect(items).toHaveLength(2);
    expect(w.find("[data-testid=media-alt]").exists()).toBe(false);
    expect(w.find("[data-testid=media-credit]").exists()).toBe(false);
    expect(w.find("[data-testid=media-focal]").exists()).toBe(false);
    const edit = items[0].get("[data-testid=media-edit-link]");
    expect(edit.attributes("href")).toBe("/admin/medien?id=101");
    expect(edit.text()).toBe("Edit in the media library");
  });

  it("uploads files and reloads", async () => {
    api.upload.mockResolvedValue(link(3, 2));
    const w = await mountSection(5);
    const input = w.get("[data-testid=media-input]");
    const file = new File(["x"], "a.png", { type: "image/png" });
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    await input.trigger("change");
    await flushPromises();
    expect(api.upload).toHaveBeenCalledWith(5, file);
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("changes the role and the key flag", async () => {
    api.update.mockResolvedValue({ requires_key: true });
    const w = await mountSection(5);
    await w.findAll("[data-testid=media-role]")[1].setValue("cover");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 2, { role: "cover" });
    await w.findAll("input[role=switch]")[0].setValue(true);
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, { requires_key: true });
  });

  it("changes the image fit", async () => {
    api.update.mockResolvedValue({ media: { fit: "contain", effective_fit: "contain" } });
    const w = await mountSection(5);
    await w.findAll("[data-testid=media-fit]")[0].setValue("contain");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 1, { fit: "contain" });
  });

  it("rewrites the orders after a keyboard move", async () => {
    api.update.mockResolvedValue(link(1, 1));
    const w = await mountSection(5);
    await w
      .findAll("[data-testid=media-item] .drag-handle")[0]
      .trigger("keydown", { key: "ArrowDown", altKey: true });
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(5, 2, { order: 0 });
    expect(api.update).toHaveBeenCalledWith(5, 1, { order: 1 });
  });

  it("removes the link and restores it with undo", async () => {
    api.remove.mockResolvedValue(undefined);
    api.link.mockResolvedValue(link(9, 0));
    const w = await mountSection(5);
    await w.findAll("[data-testid=media-remove]")[0].trigger("click");
    await flushPromises();
    expect(api.remove).toHaveBeenCalledWith(5, 1);
    const toast = useUndoToast();
    expect(toast.visible.value).toBe(true);
    await toast.undo();
    expect(api.link).toHaveBeenCalledWith(5, {
      media_id: 101,
      role: "cover",
      requires_key: false,
      order: 0,
    });
  });

  it("attaches an existing asset from the library", async () => {
    api.library.mockResolvedValue([
      { id: 101, url: "/a.png", kind: "image" },
      { id: 300, url: "/b.png", kind: "image" },
    ]);
    api.link.mockResolvedValue(link(3, 2));
    const w = await mountSection(5);
    await w.get("[data-testid=media-library]").trigger("click");
    await flushPromises();
    const offered = w.findAll("[data-testid=media-library-item]");
    expect(offered).toHaveLength(1);
    await offered[0].trigger("click");
    await flushPromises();
    expect(api.link).toHaveBeenCalledWith(5, { media_id: 300 });
  });

  it("shows an error and reloads when an action fails", async () => {
    api.update.mockRejectedValue(new Error("x"));
    const w = await mountSection(5);
    await w.findAll("[data-testid=media-role]")[0].setValue("gallery");
    await flushPromises();
    expect(w.get("[data-testid=media-error]").text()).toBe("Media action failed.");
  });
});
