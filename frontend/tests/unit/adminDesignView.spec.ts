import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import { resetSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";
import { useAdminPalette } from "@/composables/useAdminPalette";

const api = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  palettes: vi.fn(),
  previewPdf: vi.fn(),
}));
vi.mock("@/api/admin/design", () => ({ designApi: api }));

import AdminDesignView from "@/views/admin/design/AdminDesignView.vue";

const base = {
  accent: "#6b8f71",
  work: "#5d7f98",
  school: "#6b8f71",
  life: "#c79563",
  bg: "#f4f6f1",
  surface: "#fdfefb",
  ink: "#1f2a22",
  muted: "#627066",
};
const PALETTES: Record<string, typeof base> = Object.fromEntries(
  ["Salbei", "Mint", "Aqua Rosa"].map((name) => [name, base]),
);

const person = {
  slug: "jane",
  first_name: "Jane",
  last_name: "Doe",
  title: "Engineer",
  title_de: "Ingenieurin",
  radio_palette: "Aqua Rosa",
  pdf_design: "a",
  pdf_variant: "full",
  pdf_palette: "",
  updated_at: "2026-01-01T00:00:00Z",
};

async function mountView(locale: "de" | "en" = "de") {
  const w = mount(AdminDesignView, { global: { plugins: [adminI18n(locale)] } });
  await flushPromises();
  return w;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  resetSaveStatus();
  useAdminPalette().setPalette(null);
  api.load.mockResolvedValue({ ...person });
  api.palettes.mockResolvedValue({ palettes: PALETTES, default_palette: "Aqua Rosa" });
  api.save.mockImplementation(async () => ({ ...person, updated_at: "2026-01-02T00:00:00Z" }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  useUndoToast().dismiss();
});

describe("AdminDesignView", () => {
  it("lists all palettes, marks the current one and applies it to the admin", async () => {
    const w = await mountView();
    const tiles = w.findAll("[data-palette]");
    expect(tiles).toHaveLength(Object.keys(PALETTES).length);
    expect(w.find('[data-palette="Aqua Rosa"]').attributes("aria-checked")).toBe("true");
    expect(useAdminPalette().palette.value?.name).toBe("Aqua Rosa");
    expect(w.find("[data-testid=palette-preview]").text()).toContain("Jane Doe");
  });

  it("saves a palette change after 700 ms with the version token and offers undo", async () => {
    const w = await mountView();
    await w.find('[data-palette="Salbei"]').trigger("click");
    expect(useAdminPalette().palette.value?.name).toBe("Salbei");
    expect(useUndoToast().canUndo.value).toBe(true);
    expect(api.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(700);
    expect(api.save).toHaveBeenCalledWith("jane", {
      radio_palette: "Salbei",
      pdf_design: "a",
      pdf_variant: "full",
      pdf_palette: "",
      expected_updated_at: "2026-01-01T00:00:00Z",
    });
    await useUndoToast().undo();
    await vi.advanceTimersByTimeAsync(700);
    expect(api.save.mock.calls[1][1]).toMatchObject({
      radio_palette: "Aqua Rosa",
      expected_updated_at: "2026-01-02T00:00:00Z",
    });
    expect(useAdminPalette().palette.value?.name).toBe("Aqua Rosa");
  });

  it("maps the three formats to design and variant", async () => {
    const w = await mountView();
    const buttons = w.find("[data-testid=pdf-format]").findAll("button");
    expect(buttons.map((b) => b.text())).toEqual([
      "Lebenslauf",
      "Einseiter klassisch",
      "Einseiter zweispaltig",
    ]);
    await buttons[2].trigger("click");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.save.mock.calls[0][1]).toMatchObject({ pdf_design: "b", pdf_variant: "onepager" });
    await buttons[1].trigger("click");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.save.mock.calls[1][1]).toMatchObject({ pdf_design: "a", pdf_variant: "onepager" });
  });

  it("falls back to a one-pager for an invalid stored combination", async () => {
    api.load.mockResolvedValue({ ...person, pdf_design: "b", pdf_variant: "full" });
    const w = await mountView();
    const pressed = w.find("[data-testid=pdf-format]").findAll("button[aria-pressed=true]");
    expect(pressed.map((b) => b.text())).toEqual(["Einseiter zweispaltig"]);
  });

  it("PDF palette: 'Wie Radio' stores an empty value, 'Eigene' a name", async () => {
    const w = await mountView();
    expect(w.find("[data-testid=pdf-palette-select]").exists()).toBe(false);
    const modes = w.find("[data-testid=pdf-palette-mode]").findAll("button");
    await modes[1].trigger("click");
    const select = w.find("[data-testid=pdf-palette-select]");
    expect((select.element as HTMLSelectElement).value).toBe("Aqua Rosa");
    await select.setValue("Mint");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.save.mock.calls.at(-1)?.[1]).toMatchObject({ pdf_palette: "Mint" });
    await modes[0].trigger("click");
    await vi.advanceTimersByTimeAsync(700);
    expect(api.save.mock.calls.at(-1)?.[1]).toMatchObject({ pdf_palette: "" });
  });

  it("opens the PDF preview in a new tab with the current defaults", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    api.previewPdf.mockResolvedValue(new Blob(["%PDF"]));
    const w = await mountView();
    await w.find("[data-testid=pdf-preview-en]").trigger("click");
    await flushPromises();
    expect(api.previewPdf).toHaveBeenCalledWith("en", "a", "full", "");
    expect(tab.location.href).toBe("blob:x");
  });

  it("closes the tab and shows an error when the preview fails", async () => {
    const tab = { location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    api.previewPdf.mockRejectedValue({ response: { status: 404 } });
    const w = await mountView();
    await w.find("[data-testid=pdf-preview-de]").trigger("click");
    await flushPromises();
    expect(tab.close).toHaveBeenCalled();
    expect(w.find(".error").text()).toContain("veröffentlichten");
  });

  it("shows an error with retry when loading fails", async () => {
    api.load.mockRejectedValueOnce(new Error("x"));
    const w = await mountView();
    expect(w.find("[role=alert]").exists()).toBe(true);
    await w.find("[data-testid=design-retry]").trigger("click");
    await flushPromises();
    expect(w.findAll("[data-palette]").length).toBeGreaterThan(0);
  });

  it("shows only the current palette when the options endpoint fails", async () => {
    api.palettes.mockRejectedValue(new Error("down"));
    api.load.mockResolvedValue({ ...person, palette: { name: "Aqua Rosa", ...base } });
    const w = await mountView("en");
    expect(w.findAll("[data-palette]")).toHaveLength(1);
  });

  it("shows the load error when there are no palettes at all", async () => {
    api.palettes.mockRejectedValue(new Error("down"));
    const w = await mountView("en");
    expect(w.find("[role=alert]").exists()).toBe(true);
  });
});
