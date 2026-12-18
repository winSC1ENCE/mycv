import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";

const api = vi.hoisted(() => ({
  techList: vi.fn(),
  techCreate: vi.fn(),
  techUpdate: vi.fn(),
  techDestroy: vi.fn(),
  techReorder: vi.fn(),
  langList: vi.fn(),
  langCreate: vi.fn(),
  langUpdate: vi.fn(),
  langDestroy: vi.fn(),
  langReorder: vi.fn(),
  usage: vi.fn(),
  reassign: vi.fn(),
}));
vi.mock("@/api/admin/stack", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  stackTechApi: {
    list: api.techList,
    create: api.techCreate,
    update: api.techUpdate,
    destroy: api.techDestroy,
    reorder: api.techReorder,
  },
  stackLanguageApi: {
    list: api.langList,
    create: api.langCreate,
    update: api.langUpdate,
    destroy: api.langDestroy,
    reorder: api.langReorder,
  },
  techUsage: api.usage,
  reassignTech: api.reassign,
}));

import AdminStackView from "@/views/admin/stack/AdminStackView.vue";

const tech = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  slug: name.toLowerCase(),
  category: "",
  level: 3,
  order: id,
  show_in_radio: false,
  ...over,
});
const lang = (id: number, name: string) => ({
  id,
  name,
  name_de: name,
  code: name.slice(0, 2).toUpperCase(),
  cefr: "B2",
  order: id,
  updated_at: "2026-12-18T10:00:00Z",
});

function mountView() {
  return mount(AdminStackView, {
    global: { plugins: [adminI18n("en")], stubs: { teleport: true } },
    attachTo: document.body,
  });
}

describe("AdminStackView", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSaveStatus();
    Object.values(api).forEach((fn) => fn.mockReset());
    api.techList.mockResolvedValue([
      tech(1, "Python", { level: 5, show_in_radio: true, category: "Lang" }),
      tech(2, "Docker"),
    ]);
    api.langList.mockResolvedValue([lang(1, "German")]);
    api.usage.mockResolvedValue(new Map([[2, [10, 11]]]));
    api.techUpdate.mockResolvedValue({});
    api.techDestroy.mockResolvedValue(undefined);
    api.techReorder.mockResolvedValue(undefined);
    api.langUpdate.mockResolvedValue({ updated_at: "2026-12-18T11:00:00Z" });
    api.langDestroy.mockResolvedValue(undefined);
    api.langReorder.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.useRealTimers();
    useUndoToast().dismiss();
  });

  it("shows rows, radio count and the preview", async () => {
    const w = mountView();
    await flushPromises();
    expect(w.findAll("[data-testid^='tech-row-']")).toHaveLength(2);
    expect(w.get("[data-testid='radio-count']").text()).toBe("1 in the radio");
    expect(w.find("[data-testid='radio-empty']").exists()).toBe(false);
    expect(w.get("[data-testid='stack-preview']").text()).toContain("Python");
    expect(w.get("[data-testid='stack-preview']").text()).not.toContain("Docker");
    w.unmount();
  });

  it("warns when nothing is in the radio", async () => {
    api.techList.mockResolvedValue([tech(1, "Python")]);
    const w = mountView();
    await flushPromises();
    expect(w.find("[data-testid='radio-empty']").exists()).toBe(true);
    expect(w.get("[data-testid='stack-preview']").text()).toContain("Empty");
    w.unmount();
  });

  it("shows a reload button when loading fails", async () => {
    api.techList.mockRejectedValueOnce(new Error("x"));
    const w = mountView();
    await flushPromises();
    expect(w.find("[role='alert']").exists()).toBe(true);
    await w.get("[role='alert'] button").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid^='tech-row-']")).toHaveLength(2);
    w.unmount();
  });

  it("autosaves name, level and radio switch after 700 ms", async () => {
    const w = mountView();
    await flushPromises();
    const row = w.get("[data-testid='tech-row-2']");
    await row.get("[data-testid='tech-name']").setValue("Docker CE");
    await row.get("input[role='switch']").setValue(true);
    await row.findAll(".level button")[3].trigger("click");
    expect(api.techUpdate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(700);
    expect(api.techUpdate).toHaveBeenCalledTimes(1);
    expect(api.techUpdate).toHaveBeenCalledWith(2, {
      name: "Docker CE",
      category: "",
      level: 4,
      show_in_radio: true,
    });
    expect(w.get("[data-testid='radio-count']").text()).toBe("2 in the radio");
    w.unmount();
  });

  it("does not save an empty name", async () => {
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='tech-row-2'] [data-testid='tech-name']").setValue("  ");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.techUpdate).not.toHaveBeenCalled();
    w.unmount();
  });

  it("filters by search and adds the searched name", async () => {
    api.techCreate.mockResolvedValue(tech(3, "Rust", { show_in_radio: true, order: 2 }));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='stack-search']").setValue("rust");
    expect(w.find("[data-testid='stack-no-hits']").text()).toContain("rust");
    await w.get("form[role='search']").trigger("submit");
    await flushPromises();
    expect(api.techCreate).toHaveBeenCalledWith({
      name: "rust",
      category: "",
      level: 3,
      show_in_radio: true,
      order: 3,
    });
    expect(w.findAll("[data-testid^='tech-row-']")).toHaveLength(3);
    w.unmount();
  });

  it("adds with the default name when the search is empty", async () => {
    api.techCreate.mockResolvedValue(tech(3, "New technology"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='stack-add']").trigger("click");
    await flushPromises();
    expect(api.techCreate.mock.calls[0][0].name).toBe("New technology");
    w.unmount();
  });

  it("deletes with an undo toast that names the usage and restores it", async () => {
    api.techCreate.mockResolvedValue(tech(9, "Docker"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='tech-row-2'] [data-testid='tech-delete']").trigger("click");
    await flushPromises();
    expect(api.techDestroy).toHaveBeenCalledWith(2);
    expect(w.findAll("[data-testid^='tech-row-']")).toHaveLength(1);
    const toast = useUndoToast();
    expect(toast.label.value).toBe('"Docker" deleted, was assigned 2x');
    await toast.undo();
    await flushPromises();
    expect(api.techCreate).toHaveBeenCalled();
    expect(api.reassign).toHaveBeenCalledWith([10, 11], 9);
    expect(w.findAll("[data-testid^='tech-row-']")).toHaveLength(2);
    w.unmount();
  });

  it("deletes an unused technology with the plain message", async () => {
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='tech-row-1'] [data-testid='tech-delete']").trigger("click");
    await flushPromises();
    expect(useUndoToast().label.value).toBe('"Python" deleted');
    await vi.advanceTimersByTimeAsync(800);
    expect(api.techUpdate).not.toHaveBeenCalled();
    w.unmount();
  });

  it("keeps the row and notifies when delete fails", async () => {
    api.techDestroy.mockRejectedValue(new Error("x"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='tech-row-1'] [data-testid='tech-delete']").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid^='tech-row-']")).toHaveLength(2);
    w.unmount();
  });

  it("notifies when adding fails", async () => {
    api.techCreate.mockRejectedValue(new Error("x"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='stack-add']").trigger("click");
    await flushPromises();
    expect(useUndoToast().label.value).toBe("Could not add");
    w.unmount();
  });

  it("autosaves a language with the lock token and updates it", async () => {
    const w = mountView();
    await flushPromises();
    const row = w.get("[data-testid='lang-row-1']");
    await row.get("[data-testid='lang-name-en']").setValue("Deutsch X");
    await row.findAll(".seg button")[0].trigger("click");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.langUpdate).toHaveBeenCalledWith(1, {
      name: "Deutsch X",
      name_de: "German",
      code: "GE",
      cefr: "A1",
      expected_updated_at: "2026-12-18T10:00:00Z",
    });
    await row.get("[data-testid='lang-code']").setValue("d3e");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.langUpdate.mock.calls[1][1]).toMatchObject({
      code: "DE",
      expected_updated_at: "2026-12-18T11:00:00Z",
    });
    w.unmount();
  });

  it("does not save a language without code", async () => {
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='lang-code']").setValue("");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.langUpdate).not.toHaveBeenCalled();
    w.unmount();
  });

  it("adds a language only when valid", async () => {
    api.langCreate.mockResolvedValue(lang(2, "French"));
    const w = mountView();
    await flushPromises();
    const add = w.get("[data-testid='new-lang-add']");
    expect(add.attributes("disabled")).toBeDefined();
    await w.get("[data-testid='new-lang-en']").setValue("French");
    await w.get("[data-testid='new-lang-de']").setValue("Franzoesisch");
    await w.get("[data-testid='new-lang-code']").setValue("fr");
    await w.get("form.lang-new").trigger("submit");
    await flushPromises();
    expect(api.langCreate).toHaveBeenCalledWith({
      name: "French",
      name_de: "Franzoesisch",
      code: "FR",
      cefr: "B1",
      order: 2,
    });
    expect(w.findAll("[data-testid^='lang-row-']")).toHaveLength(2);
    w.unmount();
  });

  it("does not submit an invalid new language", async () => {
    const w = mountView();
    await flushPromises();
    await w.get("form.lang-new").trigger("submit");
    expect(api.langCreate).not.toHaveBeenCalled();
    w.unmount();
  });

  it("notifies when adding a language fails", async () => {
    api.langCreate.mockRejectedValue(new Error("x"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='new-lang-en']").setValue("French");
    await w.get("[data-testid='new-lang-code']").setValue("FR");
    await w.get("form.lang-new").trigger("submit");
    await flushPromises();
    expect(useUndoToast().label.value).toBe("Could not add");
    w.unmount();
  });

  it("deletes a language with undo", async () => {
    api.langCreate.mockResolvedValue(lang(5, "German"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='lang-delete']").trigger("click");
    await flushPromises();
    expect(api.langDestroy).toHaveBeenCalledWith(1);
    expect(w.findAll("[data-testid^='lang-row-']")).toHaveLength(0);
    expect(w.text()).toContain("No languages yet.");
    await useUndoToast().undo();
    await flushPromises();
    expect(api.langCreate).toHaveBeenCalledWith({
      name: "German",
      name_de: "German",
      code: "GE",
      cefr: "B2",
      order: 1,
    });
    expect(w.findAll("[data-testid^='lang-row-']")).toHaveLength(1);
    w.unmount();
  });

  it("keeps the language when delete fails", async () => {
    api.langDestroy.mockRejectedValue(new Error("x"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='lang-delete']").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid^='lang-row-']")).toHaveLength(1);
    w.unmount();
  });

  it("saves the technology order after a keyboard move", async () => {
    const w = mountView();
    await flushPromises();
    const handle = w.get("[data-testid='tech-row-1'] .drag-handle");
    await handle.trigger("keydown", { key: "ArrowDown", altKey: true });
    await flushPromises();
    await vi.advanceTimersByTimeAsync(700);
    expect(api.techReorder).toHaveBeenCalledWith([2, 1]);
    w.unmount();
  });

  it("saves the language order and takes over the new lock tokens", async () => {
    api.langList.mockResolvedValue([lang(1, "German"), lang(2, "French")]);
    api.langReorder.mockResolvedValue([
      { id: 2, updated_at: "T2" },
      { id: 1, updated_at: "T1" },
    ]);
    const w = mountView();
    await flushPromises();
    await w
      .get("[data-testid='lang-row-1'] .drag-handle")
      .trigger("keydown", { key: "ArrowDown", altKey: true });
    await flushPromises();
    await vi.advanceTimersByTimeAsync(700);
    expect(api.langReorder).toHaveBeenCalledWith([2, 1]);
    await w.get("[data-testid='lang-row-1'] [data-testid='lang-name-en']").setValue("Deutsch");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.langUpdate.mock.calls[0][1].expected_updated_at).toBe("T1");
    w.unmount();
  });

  it("offers category suggestions", async () => {
    const w = mountView();
    await flushPromises();
    expect(w.findAll("#stack-categories option").map((o) => o.attributes("value"))).toEqual([
      "Lang",
    ]);
    w.unmount();
  });

  it("works without the usage hint", async () => {
    api.usage.mockRejectedValue(new Error("x"));
    const w = mountView();
    await flushPromises();
    await w.get("[data-testid='tech-row-2'] [data-testid='tech-delete']").trigger("click");
    await flushPromises();
    expect(useUndoToast().label.value).toBe('"Docker" deleted');
    w.unmount();
  });
});
