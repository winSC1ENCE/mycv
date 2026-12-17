import { describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import en from "@/locales/en.json";

vi.mock("@/api/admin", () => ({
  personApi: {
    retrieve: vi.fn(async () => ({
      slug: "nm",
      first_name: "N",
      last_name: "M",
      title: "T",
      title_de: "",
      email: "a@b.ch",
      phone: "",
      location: "",
      address: "",
      zivilstand: "",
      zivilstand_de: "",
      date_of_birth: null,
      summary: "",
      summary_de: "",
      tagline: "driven data engineer",
      tagline_de: "",
      radio_summary: "Builds platforms.",
      imprint: "Nicolas M.",
      photo: null,
      photo_funny: null,
      active_funny_theme: "none",
      pdf_design: "b",
      pdf_variant: "onepager",
      pdf_palette: "Salbei",
      updated_at: "2026-12-10T10:00:00.000000+01:00",
    })),
    update: vi.fn(async () => ({})),
  },
  cvApi: {
    pdfOptions: vi.fn(async () => ({
      palettes: ["Aqua Rosa", "Salbei"],
      default_palette: "Aqua Rosa",
      person_default: { design: "b", variant: "onepager", palette: "Salbei" },
      projects: [],
    })),
  },
}));

import AdminPersonView from "@/views/admin/AdminPersonView.vue";
import { cvApi, personApi } from "@/api/admin";

const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

describe("AdminPersonView header line", () => {
  it("limits the PDF header line to 70 characters and shows a counter", async () => {
    const wrapper = mount(AdminPersonView, {
      global: {
        plugins: [i18n],
        stubs: { RouterLink: true, FileUpload: true, MarkdownField: true },
      },
    });
    await flushPromises();
    const inputs = wrapper.findAll('input[maxlength="70"]');
    expect(inputs).toHaveLength(2);
    expect((inputs[0].element as HTMLInputElement).value).toBe("driven data engineer");
    expect(wrapper.text()).toContain("20 / 70");
    expect(wrapper.text()).toContain("0 / 70");
  });
});

describe("AdminPersonView radio text (#159)", () => {
  it("shows both radio texts with counters and saves them", async () => {
    const wrapper = mount(AdminPersonView, {
      global: {
        plugins: [i18n],
        stubs: { RouterLink: true, FileUpload: true, MarkdownField: true },
      },
    });
    await flushPromises();
    const en = wrapper.get("[data-test=radio-summary]");
    expect((en.element as HTMLTextAreaElement).value).toBe("Builds platforms.");
    expect(en.attributes("maxlength")).toBe("400");
    expect(wrapper.text()).toContain("17 / 400");
    await wrapper.get("[data-test=radio-summary-de]").setValue("Baut Plattformen.");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(personApi.update).toHaveBeenCalledWith(
      "nm",
      expect.objectContaining({
        radio_summary: "Builds platforms.",
        radio_summary_de: "Baut Plattformen.",
      }),
    );
  });
});

describe("AdminPersonView imprint (#161)", () => {
  it("shows both imprint texts with counters and saves them", async () => {
    const wrapper = mount(AdminPersonView, {
      global: {
        plugins: [i18n],
        stubs: { RouterLink: true, FileUpload: true, MarkdownField: true },
      },
    });
    await flushPromises();
    const en = wrapper.get("[data-test=imprint]");
    expect((en.element as HTMLTextAreaElement).value).toBe("Nicolas M.");
    expect(en.attributes("maxlength")).toBe("1000");
    expect(wrapper.text()).toContain("10 / 1000");
    expect(wrapper.text()).toContain("Imprint (DE)");
    await wrapper.get("[data-test=imprint-de]").setValue("Nicolas M.\nBern");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(personApi.update).toHaveBeenCalledWith(
      "nm",
      expect.objectContaining({ imprint: "Nicolas M.", imprint_de: "Nicolas M.\nBern" }),
    );
  });
});

describe("AdminPersonView PDF defaults", () => {
  async function mountView() {
    const wrapper = mount(AdminPersonView, {
      global: {
        plugins: [i18n],
        stubs: { RouterLink: true, FileUpload: true, MarkdownField: true },
      },
    });
    await flushPromises();
    return wrapper;
  }

  it("shows the stored defaults and the palettes of the server", async () => {
    const wrapper = await mountView();
    expect((wrapper.find('[data-test="pdf-design"]').element as HTMLSelectElement).value).toBe("b");
    expect((wrapper.find('[data-test="pdf-variant"]').element as HTMLSelectElement).value).toBe(
      "onepager",
    );
    const palette = wrapper.find('[data-test="pdf-palette"]');
    expect((palette.element as HTMLSelectElement).value).toBe("Salbei");
    expect(palette.findAll("option").map((o) => o.text())).toEqual([
      "Server default",
      "Aqua Rosa",
      "Salbei",
    ]);
  });

  it("forces design A for the full version and saves the defaults", async () => {
    const wrapper = await mountView();
    await wrapper.find('[data-test="pdf-variant"]').setValue("full");
    const design = wrapper.find('[data-test="pdf-design"]');
    expect((design.element as HTMLSelectElement).value).toBe("a");
    expect(design.attributes("disabled")).toBeDefined();
    await wrapper.find("form").trigger("submit");
    await flushPromises();
    expect(personApi.update).toHaveBeenCalledWith(
      "nm",
      expect.objectContaining({ pdf_design: "a", pdf_variant: "full", pdf_palette: "Salbei" }),
    );
  });

  it("still offers the server default when the palettes cannot be loaded", async () => {
    vi.mocked(cvApi.pdfOptions).mockRejectedValueOnce(new Error("down"));
    const wrapper = await mountView();
    expect(wrapper.find('[data-test="pdf-palette"]').findAll("option")).toHaveLength(1);
  });
});

describe("AdminPersonView version token (#162)", () => {
  const mountIt = async () => {
    const wrapper = mount(AdminPersonView, {
      global: {
        plugins: [i18n],
        stubs: { RouterLink: true, FileUpload: true, MarkdownField: true },
      },
    });
    await flushPromises();
    return wrapper;
  };

  it("sends the loaded updated_at and uses the answer for the next save", async () => {
    vi.mocked(personApi.update).mockResolvedValueOnce({ updated_at: "T2" } as never);
    const wrapper = await mountIt();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(personApi.update).toHaveBeenLastCalledWith(
      "nm",
      expect.objectContaining({ expected_updated_at: "2026-12-10T10:00:00.000000+01:00" }),
    );
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(personApi.update).toHaveBeenLastCalledWith(
      "nm",
      expect.objectContaining({ expected_updated_at: "T2" }),
    );
  });

  it("keeps the old token when the answer carries none", async () => {
    vi.mocked(personApi.update).mockResolvedValueOnce({} as never);
    const wrapper = await mountIt();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(personApi.update).toHaveBeenLastCalledWith(
      "nm",
      expect.objectContaining({ expected_updated_at: "2026-12-10T10:00:00.000000+01:00" }),
    );
  });

  it("shows a reload message on 409 and reloads the stored person", async () => {
    vi.mocked(personApi.update).mockRejectedValueOnce({
      response: { status: 409, data: { code: "stale_update" } },
    });
    const wrapper = await mountIt();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("[data-test=stale]").text()).toContain("Changed in the meantime");
    expect(wrapper.text()).not.toContain("Save failed.");
    const loads = vi.mocked(personApi.retrieve).mock.calls.length;
    await wrapper.get("[data-test=reload]").trigger("click");
    await flushPromises();
    expect(personApi.retrieve).toHaveBeenCalledTimes(loads + 1);
    expect(wrapper.find("[data-test=stale]").exists()).toBe(false);
  });

  it("shows a plain error for other failures", async () => {
    vi.mocked(personApi.update).mockRejectedValueOnce({ response: { status: 500 } });
    const wrapper = await mountIt();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.text()).toContain("Save failed.");
    expect(wrapper.find("[data-test=stale]").exists()).toBe(false);
  });
});
