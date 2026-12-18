import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";
import SortableList from "@/components/admin/SortableList.vue";

const api = vi.hoisted(() => ({
  loadImprint: vi.fn(),
  saveImprint: vi.fn(),
  listSections: vi.fn(),
  createSection: vi.fn(),
  updateSection: vi.fn(),
  deleteSection: vi.fn(),
}));
vi.mock("@/api/admin/legal", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  legalApi: api,
}));

import AdminLegalView from "@/views/admin/legal/AdminLegalView.vue";

function section(id: number, over: Record<string, unknown> = {}) {
  return {
    id,
    key: `key-${id}`,
    title: `Title ${id}`,
    title_de: `Titel ${id}`,
    body: `Body ${id}`,
    body_de: `Text ${id}`,
    order: id - 1,
    is_visible: true,
    updated_at: `2026-12-18T10:00:0${id}Z`,
    ...over,
  };
}

async function mountView() {
  const w = mount(AdminLegalView, { global: { plugins: [adminI18n("de")] } });
  await flushPromises();
  return w;
}

async function typeInto(w: ReturnType<typeof mount>, selector: string, value: string) {
  const el = w.get(selector);
  (el.element as HTMLTextAreaElement | HTMLInputElement).value = value;
  await el.trigger("input");
}

describe("AdminLegalView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetSaveStatus();
    Object.values(api).forEach((m) => m.mockReset());
    api.loadImprint.mockResolvedValue({
      slug: "nico",
      imprint: "EN imprint",
      imprint_de: "DE Impressum",
      updated_at: "2026-12-18T09:00:00Z",
    });
    api.listSections.mockResolvedValue([section(1), section(2, { key: "credits" })]);
    api.saveImprint.mockImplementation(async (_slug, v) => ({
      slug: "nico",
      ...v,
      updated_at: "2026-12-18T09:00:01Z",
    }));
    api.updateSection.mockImplementation(async (id: number, v: Record<string, unknown>) => ({
      ...section(id),
      ...v,
      updated_at: `2026-12-18T11:00:0${id}Z`,
    }));
    api.deleteSection.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it("shows the imprint and all sections with limits and counter", async () => {
    const w = await mountView();
    expect(w.text()).toContain("Impressum");
    expect(w.findAll("[data-testid=legal-section]")).toHaveLength(2);
    expect(w.text()).toContain("Bildnachweise folgen automatisch");
    expect(w.text()).toContain("12 / 1000");
    const bodyDe = w
      .findAll("textarea")
      .find((t) => (t.element as HTMLTextAreaElement).value === "Text 1");
    expect(bodyDe?.attributes("maxlength")).toBe("4000");
    expect(w.text()).toContain("6 / 4000");
  });

  it("autosaves the imprint with the version token", async () => {
    const w = await mountView();
    await typeInto(w, "textarea[lang=de]", "Neu");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.saveImprint).toHaveBeenCalledWith(
      "nico",
      { imprint: "EN imprint", imprint_de: "Neu" },
      "2026-12-18T09:00:00Z",
    );
  });

  it("does not save on load", async () => {
    await mountView();
    await vi.advanceTimersByTimeAsync(1500);
    expect(api.saveImprint).not.toHaveBeenCalled();
    expect(api.updateSection).not.toHaveBeenCalled();
  });

  it("autosaves a changed section body and keeps the lock token", async () => {
    const w = await mountView();
    const first = w.findAll("[data-testid=legal-section]")[0]!;
    const area = first.findAll("textarea")[0]!;
    (area.element as HTMLTextAreaElement).value = "Neuer Text";
    await area.trigger("input");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.updateSection).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        body_de: "Neuer Text",
        expected_updated_at: "2026-12-18T10:00:01Z",
      }),
    );
    // second save uses the token returned by the first
    (area.element as HTMLTextAreaElement).value = "Noch neuer";
    await area.trigger("input");
    await vi.advanceTimersByTimeAsync(800);
    expect(api.updateSection).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ expected_updated_at: "2026-12-18T11:00:01Z" }),
    );
  });

  it("saves the visible switch", async () => {
    const w = await mountView();
    await w.findAll("[role=switch]")[0]!.setValue(false);
    await vi.advanceTimersByTimeAsync(800);
    expect(api.updateSection).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ is_visible: false }),
    );
  });

  it("does not save an empty English title and shows the error", async () => {
    const w = await mountView();
    const first = w.findAll("[data-testid=legal-section]")[0]!;
    const titleEn = first.get("input[lang=en]");
    (titleEn.element as HTMLInputElement).value = "";
    await titleEn.trigger("input");
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.updateSection).not.toHaveBeenCalled();
    expect(first.get("[role=alert]").text()).toContain("englische Titel");
  });

  it("adds a hidden section", async () => {
    api.createSection.mockImplementation(async (p: Record<string, unknown>) => ({
      ...section(3),
      ...p,
    }));
    const w = await mountView();
    await w.get("[data-testid=legal-add]").trigger("click");
    await flushPromises();
    expect(api.createSection).toHaveBeenCalledWith(
      expect.objectContaining({ order: 2, is_visible: false, title_de: "Neuer Abschnitt" }),
    );
    expect(api.createSection.mock.calls[0]![0].key).toMatch(/^section-[a-z0-9]+$/);
    expect(w.findAll("[data-testid=legal-section]")).toHaveLength(3);
  });

  it("deletes without dialog and restores through the undo toast", async () => {
    api.createSection.mockImplementation(async (p: Record<string, unknown>) => ({
      ...section(9),
      ...p,
    }));
    const w = await mountView();
    await w.findAll("[data-testid=legal-delete]")[0]!.trigger("click");
    await flushPromises();
    expect(api.deleteSection).toHaveBeenCalledWith(1);
    expect(w.findAll("[data-testid=legal-section]")).toHaveLength(1);
    expect(useUndoToast().canUndo.value).toBe(true);
    await useUndoToast().undo();
    await flushPromises();
    expect(api.createSection).toHaveBeenCalledWith(
      expect.objectContaining({ key: "key-1", title: "Title 1", body_de: "Text 1", order: 0 }),
    );
    const rows = w.findAll("[data-testid=legal-section]");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain("Titel 1");
  });

  it("keeps the section when deleting fails", async () => {
    api.deleteSection.mockRejectedValue(new Error("x"));
    const w = await mountView();
    await w.findAll("[data-testid=legal-delete]")[0]!.trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid=legal-section]")).toHaveLength(2);
    expect(w.text()).toContain("konnte nicht gelöscht");
  });

  it("saves the new order after dragging", async () => {
    const w = await mountView();
    (w.getComponent(SortableList) as unknown as VueWrapper).vm.$emit("reorder", [2, 1]);
    await flushPromises();
    expect(api.updateSection).toHaveBeenCalledWith(2, { order: 0 });
    expect(api.updateSection).toHaveBeenCalledWith(1, { order: 1 });
    const titles = w.findAll("[data-testid=legal-section] b").map((b) => b.text());
    expect(titles).toEqual(["Titel 2", "Titel 1"]);
  });

  it("shows an error with retry when loading fails", async () => {
    api.listSections.mockRejectedValueOnce(new Error("offline"));
    const w = await mountView();
    expect(w.get("[role=alert]").text()).toContain("konnte nicht geladen");
    await w.get("button.btn").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-testid=legal-section]")).toHaveLength(2);
  });
});
