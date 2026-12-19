import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  chapterTitle,
  draftFromChapter,
  draftToPatch,
  draftToPayload,
  formatDate,
  hasEnd,
  missingDe,
  missingEn,
  newDraft,
  toIso,
  validateDraft,
} from "@/views/admin/chapters/chapterForm";
import type { AdminChapter } from "@/api/adminChapters";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  destroy: vi.fn(),
  order: vi.fn(),
  mediaList: vi.fn(),
  mediaRemove: vi.fn(),
  link: vi.fn(),
  certList: vi.fn(),
  certUpdate: vi.fn(),
  techs: vi.fn(),
}));
vi.mock("@/api/admin/chapters", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  listChapters: api.list,
  adminChapterApi: {
    retrieve: api.retrieve,
    create: api.create,
    update: api.update,
    destroy: api.destroy,
  },
  saveChapterOrder: api.order,
  chapterMediaApi: { list: api.mediaList, remove: api.mediaRemove },
  linkMedia: api.link,
  listLibrary: vi.fn(async () => []),
  listTechnologies: api.techs,
  adminCertificateApi: {
    listForChapter: api.certList,
    update: api.certUpdate,
    create: vi.fn(),
    destroy: vi.fn(),
    upload: vi.fn(),
  },
}));

// The speech text card of the detail page: no texts yet (tested in adminAudioChapter.spec.ts).
vi.mock("@/api/admin/audio", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  audioApi: { listSpeechTexts: vi.fn(async () => []) },
}));

import AdminChaptersView from "@/views/admin/chapters/AdminChaptersView.vue";
import AdminChapterDetailView from "@/views/admin/chapters/AdminChapterDetailView.vue";

function chapter(over: Partial<AdminChapter> = {}): AdminChapter {
  return {
    ...newDraft("work"),
    id: 1,
    start: "2023-11-01",
    end: null,
    technologies: [],
    title: "Engineer",
    title_de: "Ingenieur",
    organisation: "Acme",
    visibility: "public",
    certificates: [],
    updated_at: "T1",
    ...over,
  } as unknown as AdminChapter;
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/admin/kapitel", name: "admin-chapters", component: { template: "<div />" } },
      { path: "/admin/kapitel/:id", name: "admin-chapter", component: AdminChapterDetailView },
      { path: "/admin/medien", name: "admin-media", component: { template: "<div />" } },
    ],
  });
}

async function mountAt(path: string) {
  const router = makeRouter();
  await router.push(path);
  await router.isReady();
  const w = mount(path.endsWith("kapitel") ? AdminChaptersView : AdminChapterDetailView, {
    attachTo: document.body,
    global: { plugins: [adminI18n("en"), router], stubs: { teleport: true } },
  });
  await flushPromises();
  return { w, router };
}

beforeEach(() => {
  vi.useFakeTimers();
  resetSaveStatus();
  Object.values(api).forEach((f) => f.mockReset());
  api.list.mockResolvedValue([
    chapter({
      certificates: [
        { id: 7, name: "A", name_de: "A", has_file: true },
        { id: 8, name: "B", name_de: "B", has_file: false },
      ],
    }),
    chapter({
      id: 2,
      kind: "hobby",
      title: "Football",
      title_de: "",
      visibility: "private",
      start: null,
      order: 1,
    }),
    chapter({
      id: 3,
      kind: "education",
      title: "Uni",
      title_de: "Uni",
      organisation: "ETH",
      order: 2,
    }),
  ]);
  api.retrieve.mockImplementation(async (id: number) => chapter({ id }));
  api.techs.mockResolvedValue([{ id: 3, name: "Python" }]);
  api.mediaList.mockResolvedValue([]);
  api.certList.mockResolvedValue([]);
  api.order.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  useUndoToast().dismiss();
});

describe("chapterForm helpers", () => {
  it("builds ISO dates by precision", () => {
    expect(toIso({ year: "1998", month: "", day: "" }, "year", false)).toBe("1998-01-01");
    expect(toIso({ year: "1998", month: "", day: "" }, "year", true)).toBe("1998-12-31");
    expect(toIso({ year: "2024", month: "2", day: "" }, "month", true)).toBe("2024-02-29");
    expect(toIso({ year: "1998", month: "3", day: "4" }, "day", false)).toBe("1998-03-04");
    expect(toIso({ year: "1998", month: "2", day: "31" }, "day", false)).toBeNull();
    expect(toIso({ year: "98", month: "", day: "" }, "year", false)).toBeNull();
    expect(toIso({ year: "1998", month: "13", day: "" }, "month", false)).toBeNull();
  });

  it("validates required title, start (not for hobby) and end order", () => {
    const d = newDraft("work");
    expect(validateDraft(d)).toEqual({ title: "required", start: "required" });
    d.title_de = "nur deutsch";
    expect(validateDraft(d)).toEqual({ start: "required" });
    d.title_de = "";
    const h = newDraft("hobby");
    h.title = "x";
    expect(validateDraft(h)).toEqual({});
    d.title = "x";
    d.start = { year: "2020", month: "5", day: "" };
    d.ongoing = false;
    d.end = { year: "2019", month: "1", day: "" };
    expect(validateDraft(d).end).toBe("beforeStart");
    d.end = { year: "", month: "", day: "" };
    expect(validateDraft(d).end).toBe("invalid");
    d.start = { year: "2020", month: "", day: "" };
    expect(validateDraft(d).start).toBe("invalid");
    d.kind = "project";
    d.url = "ftp://x";
    expect(validateDraft(d).url).toBe("url");
  });

  it("treats a milestone as a date: no end validated, payload without end", () => {
    const m = newDraft("milestone");
    m.title = "x";
    m.start = { year: "1976", month: "11", day: "11" };
    m.start_precision = "day";
    expect(hasEnd("milestone")).toBe(false);
    expect(hasEnd("work")).toBe(true);
    // A stale end (e.g. kind switched from work) is neither validated nor sent.
    m.ongoing = false;
    m.end = { year: "1970", month: "1", day: "" };
    m.end_precision = "year";
    expect(validateDraft(m)).toEqual({});
    const p = draftToPayload(m);
    expect(p.start).toBe("1976-11-11");
    expect(p.end).toBeNull();
    expect(p.end_precision).toBe("month");
    const loaded = draftFromChapter(
      chapter({ kind: "milestone", start: "1976-11-11", end: "1980-01-31" }),
    );
    expect(loaded.ongoing).toBe(true);
    expect(draftToPayload(loaded).end).toBeNull();
  });

  it("round-trips a chapter to a payload", () => {
    const d = draftFromChapter(chapter({ subtype: "bogus" }));
    expect(d.ongoing).toBe(true);
    const p = draftToPayload(d);
    expect(p.start).toBe("2023-11-01");
    expect(p.end).toBeNull();
    expect(p.subtype).toBe("");
    expect("id" in p).toBe(false);
    const h = newDraft("hobby");
    expect(draftToPayload(h).start).toBeNull();
  });
});

describe("draftToPatch", () => {
  it("sends everything without a baseline and no token without updated_at", () => {
    const d = { ...newDraft("project"), title: "x", subtype: "code" };
    expect(draftToPatch(d)).toMatchObject({ title: "x", subtype: "code" });
    expect(draftToPatch(d)).not.toHaveProperty("expected_updated_at");
  });

  it("sends only differences to the baseline plus the token", () => {
    const d = draftFromChapter(
      chapter({ kind: "project", subtype: "code", updated_at: "T" } as Partial<AdminChapter>),
    );
    expect(draftToPatch(d)).toEqual({ expected_updated_at: "T" });
    d.summary = "changed";
    expect(draftToPatch(d)).toEqual({ summary: "changed", expected_updated_at: "T" });
  });
});

describe("chapter helpers (admin rebuild)", () => {
  it("detects missing translations and formats dates", () => {
    const c = chapter({ title: "A", title_de: "", summary: "", summary_de: "" });
    expect(missingDe(c)).toBe(true);
    expect(missingEn(c)).toBe(false);
    expect(missingEn(chapter({ title: "", title_de: "x" }))).toBe(true);
    expect(chapterTitle(chapter({ title: "A", title_de: "" }))).toBe("A");
    expect(chapterTitle(chapter({ title: "A", title_de: "B" }))).toBe("B");
    expect(formatDate("2019-03-04", "year")).toBe("2019");
    expect(formatDate("2019-03-04", "month")).toBe("03.2019");
    expect(formatDate("2019-03-04", "day")).toBe("04.03.2019");
    expect(formatDate(null, "day")).toBe("");
  });

  it("falls back to the German title for the API's required English one", () => {
    const d = { ...newDraft("hobby"), title_de: "Nur DE" };
    expect(draftToPayload(d).title).toBe("Nur DE");
    expect(draftToPayload(d)).not.toHaveProperty("is_published");
  });

  it("starts private and keeps media and certificates out of the draft", () => {
    expect(newDraft("work").visibility).toBe("private");
    const d = draftFromChapter(chapter({ certificates: [{ id: 1 }] } as Partial<AdminChapter>));
    expect(d).not.toHaveProperty("certificates");
    expect(d.id).toBe(1);
  });
});

describe("AdminChaptersView", () => {
  it("lists chapters with badges", async () => {
    const { w } = await mountAt("/admin/kapitel");
    const rows = w.findAll("[data-testid=chapter-row]");
    expect(rows).toHaveLength(3);
    expect(rows[0].text()).toContain("Ingenieur");
    expect(rows[0].text()).toContain("2 certificates");
    expect(rows[0].text()).toContain("File missing");
    expect(rows[0].text()).toContain("PDF");
    expect(rows[1].text()).toContain("DE missing");
    expect(rows[1].find("[data-testid=visibility-badge]").text()).toBe("Private");
    expect(rows[0].find("[data-testid=visibility-badge]").exists()).toBe(false);
    w.unmount();
  });

  it("filters by search, lane and certificate", async () => {
    const { w } = await mountAt("/admin/kapitel");
    await w.get("[data-testid=chapter-search]").setValue("eth");
    expect(w.findAll("[data-testid=chapter-row]")).toHaveLength(1);
    await w.get("[data-testid=chapter-search]").setValue("");
    await w.get("[data-testid=filter-hobby]").trigger("click");
    expect(w.findAll("[data-testid=chapter-row]")).toHaveLength(1);
    await w.get("[data-testid=filter-hobby]").trigger("click");
    await w.get("[data-testid=filter-cert]").trigger("click");
    expect(w.findAll("[data-testid=chapter-row]")).toHaveLength(1);
    await w.get("[data-testid=chapter-search]").setValue("zzz");
    expect(w.find("[data-testid=chapter-empty]").exists()).toBe(true);
    w.unmount();
  });

  it("duplicates a chapter as private and opens the copy", async () => {
    api.create.mockResolvedValue(chapter({ id: 9 }));
    const { w, router } = await mountAt("/admin/kapitel");
    await w.findAll("[data-testid=chapter-duplicate]")[0].trigger("click");
    await flushPromises();
    const payload = api.create.mock.calls[0][0];
    expect(payload).toMatchObject({
      title: "Engineer (copy)",
      title_de: "Ingenieur (Kopie)",
      visibility: "private",
    });
    expect(router.currentRoute.value.params.id).toBe("9");
    w.unmount();
  });

  it("shows an error when loading fails", async () => {
    api.list.mockRejectedValue(new Error("x"));
    const { w } = await mountAt("/admin/kapitel");
    expect(w.find("[role=alert]").exists()).toBe(true);
    w.unmount();
  });

  it("autosaves the new order after a keyboard move", async () => {
    const { w } = await mountAt("/admin/kapitel");
    const handles = w.findAll("[data-testid=chapter-row] .drag-handle");
    await handles[0].trigger("keydown", { key: "ArrowDown", altKey: true });
    await vi.advanceTimersByTimeAsync(800);
    expect(api.order).toHaveBeenCalledOnce();
    expect(api.order.mock.calls[0][1]).toEqual([2, 1, 3]);
    w.unmount();
  });
});

describe("AdminChapterDetailView", () => {
  it("loads, shows both languages, no slug, no is_published, and autosaves a change", async () => {
    api.update.mockResolvedValue(chapter({ updated_at: "T2" }));
    const { w } = await mountAt("/admin/kapitel/1");
    expect(w.text()).not.toMatch(/slug/i);
    expect(w.text()).not.toMatch(/published/i);
    await w.get("#f-org").setValue("Newcorp");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update).toHaveBeenCalledOnce();
    expect(api.update.mock.calls[0]).toEqual([
      1,
      { organisation: "Newcorp", expected_updated_at: "T1" },
    ]);
    // The next save uses the new token and only the new difference.
    await w.get("#f-location").setValue("Bern");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update.mock.calls[1][1]).toEqual({ location: "Bern", expected_updated_at: "T2" });
    w.unmount();
  });

  it("switches lane, precision, visibility and the PDF flag", async () => {
    api.update.mockResolvedValue(chapter({ updated_at: "T2" }));
    const { w } = await mountAt("/admin/kapitel/1");
    await w.get("[data-testid=kind-project]").trigger("click");
    expect(w.find("[data-testid=subtype]").exists()).toBe(true);
    await w.get("[data-testid=subtype]").setValue("code");
    const seg = w.findAll(".seg button").find((b) => b.text() === "Private");
    await seg!.trigger("click");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update.mock.calls[0][1]).toMatchObject({
      kind: "project",
      subtype: "code",
      visibility: "private",
    });
    w.unmount();
  });

  it("does not save an invalid date and shows the error", async () => {
    const { w } = await mountAt("/admin/kapitel/1");
    await w.get("input[aria-label='From Year']").setValue("20");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.update).not.toHaveBeenCalled();
    expect(w.text()).toContain("Invalid date.");
    w.unmount();
  });

  it("creates a new chapter once title and start are valid, then switches to its id", async () => {
    api.create.mockResolvedValue(chapter({ id: 12, updated_at: "N1" }));
    api.retrieve.mockImplementation(async (id: number) => chapter({ id, updated_at: "N1" }));
    const { w, router } = await mountAt("/admin/kapitel/neu");
    expect(w.find("[data-testid=cert-save-first]").exists()).toBe(true);
    await w.get("input[id^='bi-'][lang='en']").setValue("Fresh");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.create).not.toHaveBeenCalled();
    await w.get("input[aria-label='From Year']").setValue("2021");
    await w.get("input[aria-label='From Month']").setValue("5");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create.mock.calls[0][0]).toMatchObject({
      title: "Fresh",
      start: "2021-05-01",
      visibility: "private",
    });
    expect(router.currentRoute.value.params.id).toBe("12");
    expect(w.find("[data-testid=cert-save-first]").exists()).toBe(false);
    expect(api.retrieve).not.toHaveBeenCalled();
    w.unmount();
  });

  it("shows a server field error", async () => {
    api.update.mockRejectedValue({ response: { status: 400, data: { title: ["Too long."] } } });
    const { w } = await mountAt("/admin/kapitel/1");
    await w.get("#f-org").setValue("x");
    await vi.advanceTimersByTimeAsync(800);
    await flushPromises();
    expect(api.update).toHaveBeenCalled();
    expect(w.text()).toContain("Too long.");
    w.unmount();
  });

  it("deletes with undo: unlinks media, then restores everything", async () => {
    api.mediaList.mockResolvedValue([
      {
        id: 5,
        role: "cover",
        requires_key: true,
        order: 0,
        media: {
          id: 50,
          kind: "image",
          url: "/m.png",
          preview_url: null,
          alt_text: "",
          fit: "auto",
          effective_fit: "cover",
        },
      },
    ]);
    api.certList.mockResolvedValue([{ id: 7, issue_date: "2020-01-01", order: 0 }]);
    api.destroy.mockResolvedValue(undefined);
    api.mediaRemove.mockResolvedValue(undefined);
    api.create.mockResolvedValue(chapter({ id: 40 }));
    api.link.mockResolvedValue({});
    api.certUpdate.mockResolvedValue({});
    const { w, router } = await mountAt("/admin/kapitel/1");
    await w.get("[data-testid=chapter-delete]").trigger("click");
    await flushPromises();
    expect(api.mediaRemove).toHaveBeenCalledWith(1, 5);
    expect(api.destroy).toHaveBeenCalledWith(1);
    expect(router.currentRoute.value.name).toBe("admin-chapters");
    const toast = useUndoToast();
    expect(toast.visible.value).toBe(true);
    expect(toast.label.value).toContain("1 certificate now without chapter");
    await toast.undo();
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.link).toHaveBeenCalledWith(40, {
      media_id: 50,
      role: "cover",
      requires_key: true,
      order: 0,
    });
    expect(api.certUpdate).toHaveBeenCalledWith(7, { chapter: 40 });
    w.unmount();
  });

  it("keeps the chapter and relinks media when the delete fails", async () => {
    api.mediaList.mockResolvedValue([
      {
        id: 5,
        role: "gallery",
        requires_key: false,
        order: 0,
        media: {
          id: 50,
          kind: "image",
          url: null,
          preview_url: null,
          alt_text: "",
          fit: "auto",
          effective_fit: "cover",
        },
      },
    ]);
    api.mediaRemove.mockResolvedValue(undefined);
    api.destroy.mockRejectedValue(new Error("x"));
    api.link.mockResolvedValue({});
    const { w, router } = await mountAt("/admin/kapitel/1");
    await w.get("[data-testid=chapter-delete]").trigger("click");
    await flushPromises();
    expect(api.link).toHaveBeenCalledWith(1, expect.objectContaining({ media_id: 50 }));
    expect(router.currentRoute.value.name).toBe("admin-chapter");
    expect(w.find("[role=alert]").exists()).toBe(true);
    w.unmount();
  });

  it("shows not found for an unknown chapter", async () => {
    api.retrieve.mockRejectedValue(new Error("404"));
    const { w } = await mountAt("/admin/kapitel/99");
    expect(w.find("[data-testid=chapter-notfound]").exists()).toBe(true);
    w.unmount();
  });
});
