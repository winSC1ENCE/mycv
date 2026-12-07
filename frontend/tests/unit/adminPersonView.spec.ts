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
      photo: null,
      photo_funny: null,
      active_funny_theme: "none",
    })),
    update: vi.fn(),
  },
}));

import AdminPersonView from "@/views/admin/AdminPersonView.vue";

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
