import { describe, expect, it, vi, beforeEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import en from "@/locales/en.json";

vi.mock("@/api/admin", () => ({
  cvApi: {
    pdf: vi.fn(async () => new Blob(["%PDF"], { type: "application/pdf" })),
    certificatesPdf: vi.fn(async () => new Blob(["%PDF"], { type: "application/pdf" })),
    pdfOptions: vi.fn(async () => ({
      palettes: ["Aqua Rosa", "Salbei"],
      default_palette: "Aqua Rosa",
      projects: [
        { slug: "p-one", name: "One", show_in_pdf: true },
        { slug: "p-two", name: "Two", show_in_pdf: false },
      ],
    })),
  },
}));

import AdminDashboardView from "@/views/admin/AdminDashboardView.vue";
import { cvApi } from "@/api/admin";

const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

async function mountView() {
  const wrapper = mount(AdminDashboardView, {
    global: { plugins: [i18n], stubs: { RouterLink: true } },
  });
  await flushPromises();
  return wrapper;
}

function byText(buttons: ReturnType<ReturnType<typeof mount>["findAll"]>, text: string) {
  return buttons.find((b) => b.text().includes(text));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  global.URL.createObjectURL = vi.fn(() => "blob:x");
  global.URL.revokeObjectURL = vi.fn();
});

describe("AdminDashboardView exports", () => {
  it("exports the CV PDF in EN and DE", async () => {
    const wrapper = await mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith(
      "en",
      expect.any(String),
      {
        design: "a",
        variant: "onepager",
        palette: "Aqua Rosa",
      },
      undefined,
    );

    await byText(rows[1].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith(
      "de",
      expect.any(String),
      {
        design: "a",
        variant: "onepager",
        palette: "Aqua Rosa",
      },
      undefined,
    );
    expect(global.URL.createObjectURL).toHaveBeenCalled();
  });

  it("exports the certificates PDF", async () => {
    const wrapper = await mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[2].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.certificatesPdf).toHaveBeenCalledWith("en", expect.any(String));
  });

  it("surfaces a generic error when an export fails", async () => {
    vi.mocked(cvApi.certificatesPdf).mockRejectedValueOnce(new Error("boom"));
    const wrapper = await mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[2].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(wrapper.find(".admin-page__error").text()).toContain("Export failed.");
  });

  it("shows a 'nothing to export' message on a 404", async () => {
    vi.mocked(cvApi.certificatesPdf).mockRejectedValueOnce({ response: { status: 404 } });
    const wrapper = await mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[2].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(wrapper.find(".admin-page__error").text()).toContain("No documents attached");
  });

  it("passes variant and design to the CV export and remembers them", async () => {
    const wrapper = await mountView();
    await wrapper.find("#pdf-design").setValue("b");
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith(
      "de",
      expect.any(String),
      {
        design: "b",
        variant: "onepager",
        palette: "Aqua Rosa",
      },
      undefined,
    );
    expect(JSON.parse(localStorage.getItem("cv-export-choice")!)).toEqual({
      design: "b",
      variant: "onepager",
      palette: "Aqua Rosa",
    });
  });

  it("forces design A for the full version", async () => {
    const wrapper = await mountView();
    await wrapper.find("#pdf-design").setValue("b");
    await wrapper.find("#pdf-variant").setValue("full");
    expect((wrapper.find("#pdf-design").element as HTMLSelectElement).value).toBe("a");
    expect(wrapper.find("#pdf-design").attributes("disabled")).toBeDefined();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith(
      "en",
      expect.any(String),
      { design: "a", variant: "full", palette: "Aqua Rosa" },
      ["p-one"],
    );
  });

  it("sends the chosen palette and the ticked projects of the full version", async () => {
    const wrapper = await mountView();
    await wrapper.find("#pdf-palette").setValue("Salbei");
    await wrapper.find("#pdf-variant").setValue("full");
    const boxes = wrapper.findAll(".dashboard-exports__projects input");
    expect(boxes).toHaveLength(2);
    await boxes[1].setValue(true);
    await boxes[0].setValue(false);
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith(
      "de",
      expect.any(String),
      { design: "a", variant: "full", palette: "Salbei" },
      ["p-two"],
    );
  });

  it("hides the project list for the one-pager", async () => {
    const wrapper = await mountView();
    expect(wrapper.find(".dashboard-exports__projects").exists()).toBe(false);
  });

  it("falls back to the default palette when the saved one is gone", async () => {
    localStorage.setItem(
      "cv-export-choice",
      JSON.stringify({ design: "a", variant: "onepager", palette: "Weg" }),
    );
    const wrapper = await mountView();
    expect((wrapper.find("#pdf-palette").element as HTMLSelectElement).value).toBe("Aqua Rosa");
  });

  it("still works when the options cannot be loaded", async () => {
    vi.mocked(cvApi.pdfOptions).mockRejectedValueOnce(new Error("down"));
    const wrapper = await mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith(
      "en",
      expect.any(String),
      { design: "a", variant: "onepager", palette: "" },
      undefined,
    );
  });

  it("restores a saved choice and ignores a broken one", async () => {
    localStorage.setItem(
      "cv-export-choice",
      JSON.stringify({ design: "b", variant: "onepager", palette: "Salbei" }),
    );
    expect(((await mountView()).find("#pdf-design").element as HTMLSelectElement).value).toBe("b");
    localStorage.setItem("cv-export-choice", "{not json");
    expect(((await mountView()).find("#pdf-variant").element as HTMLSelectElement).value).toBe(
      "onepager",
    );
  });
});
