import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import en from "@/locales/en.json";
import {
  draftFromChapter,
  draftToPatch,
  draftToPayload,
  hasEnd,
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
}));
vi.mock("@/api/adminChapters", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  adminChapterApi: api,
  chapterMediaApi: { list: vi.fn(async () => []) },
}));
vi.mock("@/api/admin", () => ({
  technologyApi: { list: vi.fn(async () => ({ results: [{ id: 3, name: "Python" }] })) },
}));

import AdminChaptersView from "@/views/admin/chapters/AdminChaptersView.vue";
import { STALE, useAdminChaptersStore } from "@/views/admin/chapters/store";

function chapter(over: Partial<AdminChapter> = {}): AdminChapter {
  return {
    ...newDraft("work"),
    id: 1,
    start: "2023-11-01",
    end: null,
    technologies: [],
    legacy_model: null,
    legacy_id: null,
    title: "Engineer",
    ...over,
  } as unknown as AdminChapter;
}

function mountView() {
  const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });
  return mount(AdminChaptersView, {
    attachTo: document.body,
    global: { plugins: [i18n, createPinia()] },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
  api.list.mockResolvedValue([
    chapter(),
    chapter({ id: 2, kind: "hobby", title: "Football", visibility: "private", start: null }),
  ]);
  // the form loads the stored record; by default it equals the list entry
  api.retrieve.mockImplementation(async (id: number) =>
    (await api.list.getMockImplementation()?.())?.find((c: AdminChapter) => c.id === id),
  );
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

describe("AdminChaptersView", () => {
  it("groups by kind and shows visibility badges", async () => {
    const w = mountView();
    await flushPromises();
    const rows = w.findAll("[data-test=chapter-row]");
    expect(rows).toHaveLength(2);
    expect(w.findAll("[data-test=visibility-badge]").map((b) => b.text())).toEqual([
      "Public",
      "Private",
    ]);
    w.unmount();
  });

  it("filters via the API", async () => {
    const w = mountView();
    await flushPromises();
    const selects = w.findAll(".chapter-filter select");
    await selects[0].setValue("hobby");
    await selects[1].setValue("private");
    expect(api.list).toHaveBeenLastCalledWith({ kind: "hobby", visibility: "private" });
    w.unmount();
  });

  it("creates a chapter with autofocus and sends the payload", async () => {
    api.create.mockResolvedValue(chapter());
    const w = mountView();
    await flushPromises();
    await w.find(".admin-page__header button").trigger("click");
    const title = w.find("form input[required]");
    expect(document.activeElement).toBe(title.element);
    await title.setValue("New job");
    await w.find("form").trigger("submit");
    expect(api.create).not.toHaveBeenCalled();
    expect(w.text()).toContain("Required.");
    await w.find("input[aria-label='Start Year']").setValue("2020");
    await w.find("input[aria-label='Start Month']").setValue("4");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(api.create).toHaveBeenCalledOnce();
    const payload = api.create.mock.calls[0][0];
    expect(payload).toMatchObject({
      title: "New job",
      start: "2020-04-01",
      end: null,
      visibility: "public",
    });
    expect(w.find("form").exists()).toBe(false);
    w.unmount();
  });

  it("shows only a date for a milestone: no end fields, start precision stays", async () => {
    api.create.mockResolvedValue(chapter());
    const w = mountView();
    await flushPromises();
    await w.find(".admin-page__header button").trigger("click");
    expect(w.findAll("fieldset legend").map((l) => l.text())).toEqual(["Start", "End"]);
    await w.find("form select").setValue("milestone");
    expect(w.findAll("fieldset legend").map((l) => l.text())).toEqual(["Date"]);
    expect(w.find("input[aria-label^='End']").exists()).toBe(false);
    const precision = w.find("fieldset select");
    expect(precision.findAll("option").map((o) => o.element.value)).toEqual([
      "year",
      "month",
      "day",
    ]);
    await w.find("form input[required]").setValue("Prize");
    await precision.setValue("day");
    await w.find("input[aria-label='Date Year']").setValue("1976");
    await w.find("input[aria-label='Date Month']").setValue("11");
    await w.find("input[aria-label='Date Day']").setValue("11");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(api.create.mock.calls[0][0]).toMatchObject({
      kind: "milestone",
      start: "1976-11-11",
      start_precision: "day",
      end: null,
    });
    w.unmount();
  });

  it("shows server field errors on 400 and keeps the form", async () => {
    api.update.mockRejectedValue({ response: { status: 400, data: { title: ["Too long."] } } });
    const w = mountView();
    await flushPromises();
    await w.findAll("button[aria-label='Edit']")[0].trigger("click");
    await flushPromises();
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(api.update).toHaveBeenCalledOnce();
    expect(w.text()).toContain("Too long.");
    w.unmount();
  });

  it("loads the subtype into the form and does not send it when unchanged (#162)", async () => {
    const project = chapter({ id: 7, kind: "project", subtype: "code", title: "P" });
    api.list.mockResolvedValue([project]);
    api.retrieve.mockResolvedValue({ ...project, updated_at: "2026-12-10T10:00:00.000000+01:00" });
    api.update.mockResolvedValue(project);
    const w = mountView();
    await flushPromises();
    await w.findAll("button[aria-label='Edit']")[0].trigger("click");
    await flushPromises();
    expect(api.retrieve).toHaveBeenCalledWith(7);
    const sub = w.findAll("form select")[1];
    expect((sub.element as HTMLSelectElement).value).toBe("code");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(7, {
      expected_updated_at: "2026-12-10T10:00:00.000000+01:00",
    });
    w.unmount();
  });

  it("sends only changed fields, the subtype when it was changed", async () => {
    const project = chapter({ id: 7, kind: "project", subtype: "code", title: "P" });
    api.list.mockResolvedValue([project]);
    api.retrieve.mockResolvedValue({ ...project, updated_at: "T1" });
    api.update.mockResolvedValue(project);
    const w = mountView();
    await flushPromises();
    await w.findAll("button[aria-label='Edit']")[0].trigger("click");
    await flushPromises();
    await w.findAll("form select")[1].setValue("woodwork");
    await w.find("form input[required]").setValue("P2");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(7, {
      title: "P2",
      subtype: "woodwork",
      expected_updated_at: "T1",
    });
    w.unmount();
  });

  it("falls back to the list copy when the fresh load fails", async () => {
    api.retrieve.mockRejectedValue(new Error("offline"));
    const w = mountView();
    await flushPromises();
    await w.findAll("button[aria-label='Edit']")[0].trigger("click");
    await flushPromises();
    expect((w.find("form input[required]").element as HTMLInputElement).value).toBe("Engineer");
    w.unmount();
  });

  describe("409 stale form", () => {
    const stale = { response: { status: 409, data: { code: "stale_update", detail: "x" } } };

    async function openStale() {
      const first = chapter({ id: 1, title: "Old", updated_at: "T1" });
      const second = chapter({ id: 1, title: "Script text", updated_at: "T2" });
      api.list.mockResolvedValue([first]);
      api.retrieve.mockResolvedValueOnce(first).mockResolvedValue(second);
      api.update.mockRejectedValue(stale);
      const w = mountView();
      await flushPromises();
      await w.findAll("button[aria-label='Edit']")[0].trigger("click");
      await flushPromises();
      await w.find("form input[required]").setValue("Form text");
      await w.find("form").trigger("submit");
      await flushPromises();
      return w;
    }

    it("shows a message with a reload action and keeps the form open", async () => {
      const w = await openStale();
      expect(api.update).toHaveBeenCalledWith(1, { title: "Form text", expected_updated_at: "T1" });
      expect(w.get("[data-test=stale]").text()).toContain("Changed in the meantime");
      expect(w.find("form").exists()).toBe(true);
      w.unmount();
    });

    it("reload shows the stored record instead of overwriting it", async () => {
      const w = await openStale();
      await w.get("[data-test=reload]").trigger("click");
      await flushPromises();
      expect(w.find("[data-test=stale]").exists()).toBe(false);
      expect((w.find("form input[required]").element as HTMLInputElement).value).toBe(
        "Script text",
      );
      w.unmount();
    });

    it("reload closes the form when the chapter is gone", async () => {
      const w = await openStale();
      api.retrieve.mockRejectedValue({ response: { status: 404 } });
      await w.get("[data-test=reload]").trigger("click");
      await flushPromises();
      expect(w.find("form").exists()).toBe(false);
      w.unmount();
    });
  });

  it("deletes only after confirmation", async () => {
    api.destroy.mockResolvedValue(undefined);
    const w = mountView();
    await flushPromises();
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const btn = w.findAll("button[aria-label='Delete']")[0];
    await btn.trigger("click");
    expect(api.destroy).not.toHaveBeenCalled();
    await btn.trigger("click");
    await flushPromises();
    expect(api.destroy).toHaveBeenCalledWith(1);
    confirmSpy.mockRestore();
    w.unmount();
  });
});

describe("store", () => {
  it("reports load and delete errors, general save errors", async () => {
    const s = useAdminChaptersStore();
    api.list.mockRejectedValueOnce(new Error("x"));
    await s.load();
    expect(s.error).toBeTruthy();
    api.destroy.mockRejectedValueOnce(new Error("x"));
    expect(await s.remove(1)).toBe(false);
    api.create.mockRejectedValueOnce(new Error("x"));
    const errs = await s.save({ ...newDraft(), title: "t" });
    expect(errs?._).toBeTruthy();
    api.update.mockRejectedValueOnce({ response: { status: 409, data: { code: "other" } } });
    expect((await s.save({ ...newDraft(), id: 3, title: "t" }))?.[STALE]).toBeUndefined();
    api.update.mockRejectedValueOnce({ response: { status: 409, data: { code: "stale_update" } } });
    expect((await s.save({ ...newDraft(), id: 3, title: "t" }))?.[STALE]).toBeTruthy();
  });

  it("ignores an older list reply that arrives after a newer one", async () => {
    const s = useAdminChaptersStore();
    let resolveAll: (v: AdminChapter[]) => void = () => {};
    api.list
      .mockImplementationOnce(() => new Promise<AdminChapter[]>((r) => (resolveAll = r)))
      .mockResolvedValueOnce([chapter({ id: 2, visibility: "key" })]);
    const first = s.load();
    s.filter.visibility = "key";
    await s.load();
    resolveAll([chapter({ id: 1 }), chapter({ id: 2, visibility: "key" })]);
    await first;
    expect(s.items.map((c) => c.id)).toEqual([2]);
    expect(s.loading).toBe(false);
  });
});
