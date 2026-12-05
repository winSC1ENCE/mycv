import { describe, expect, it, vi, beforeEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import en from "@/locales/en.json";

vi.mock("@/api/admin", () => ({
  cvApi: {
    pdf: vi.fn(async () => new Blob(["%PDF"], { type: "application/pdf" })),
    certificatesPdf: vi.fn(async () => new Blob(["%PDF"], { type: "application/pdf" })),
  },
}));

import AdminDashboardView from "@/views/admin/AdminDashboardView.vue";
import { cvApi } from "@/api/admin";

const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

function mountView() {
  return mount(AdminDashboardView, {
    global: { plugins: [i18n], stubs: { RouterLink: true } },
  });
}

function byText(buttons: ReturnType<ReturnType<typeof mountView>["findAll"]>, text: string) {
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
    const wrapper = mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith("en", expect.any(String), {
      design: "a",
      variant: "onepager",
    });

    await byText(rows[1].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith("de", expect.any(String), {
      design: "a",
      variant: "onepager",
    });
    expect(global.URL.createObjectURL).toHaveBeenCalled();
  });

  it("exports the certificates PDF", async () => {
    const wrapper = mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[2].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.certificatesPdf).toHaveBeenCalledWith("en", expect.any(String));
  });

  it("surfaces a generic error when an export fails", async () => {
    vi.mocked(cvApi.certificatesPdf).mockRejectedValueOnce(new Error("boom"));
    const wrapper = mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[2].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(wrapper.find(".admin-page__error").text()).toContain("Export failed.");
  });

  it("shows a 'nothing to export' message on a 404", async () => {
    vi.mocked(cvApi.certificatesPdf).mockRejectedValueOnce({ response: { status: 404 } });
    const wrapper = mountView();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[2].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(wrapper.find(".admin-page__error").text()).toContain("No documents attached");
  });

  it("passes variant and design to the CV export and remembers them", async () => {
    const wrapper = mountView();
    await wrapper.find("#pdf-design").setValue("b");
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "DE")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith("de", expect.any(String), {
      design: "b",
      variant: "onepager",
    });
    expect(JSON.parse(localStorage.getItem("cv-export-choice")!)).toEqual({
      design: "b",
      variant: "onepager",
    });
  });

  it("forces design A for the full version", async () => {
    const wrapper = mountView();
    await wrapper.find("#pdf-design").setValue("b");
    await wrapper.find("#pdf-variant").setValue("full");
    expect((wrapper.find("#pdf-design").element as HTMLSelectElement).value).toBe("a");
    expect(wrapper.find("#pdf-design").attributes("disabled")).toBeDefined();
    const rows = wrapper.findAll(".dashboard-exports__row");
    await byText(rows[1].findAll("button"), "EN")!.trigger("click");
    await flushPromises();
    expect(cvApi.pdf).toHaveBeenCalledWith("en", expect.any(String), {
      design: "a",
      variant: "full",
    });
  });

  it("restores a saved choice and ignores a broken one", async () => {
    localStorage.setItem("cv-export-choice", JSON.stringify({ design: "b", variant: "onepager" }));
    expect((mountView().find("#pdf-design").element as HTMLSelectElement).value).toBe("b");
    localStorage.setItem("cv-export-choice", "{not json");
    expect((mountView().find("#pdf-variant").element as HTMLSelectElement).value).toBe("onepager");
  });
});
