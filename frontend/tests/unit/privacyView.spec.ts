import { describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import de from "@/locales/de.json";
import en from "@/locales/en.json";

vi.mock("@unhead/vue", () => ({ useHead: vi.fn() }));

import PrivacyView from "@/views/PrivacyView.vue";

function render(locale: "de" | "en") {
  const i18n = createI18n({ legacy: false, locale, messages: { de, en } });
  return mount(PrivacyView, {
    global: { plugins: [i18n], stubs: { "router-link": { template: "<a><slot /></a>" } } },
  });
}

describe("PrivacyView", () => {
  it("renders all sections in German", () => {
    const w = render("de");
    expect(w.findAll("h2")).toHaveLength(6);
    expect(w.text()).toContain("keine Cookies");
    expect(w.text()).toContain("Hetzner");
  });

  it("renders English text", () => {
    const w = render("en");
    expect(w.find("h1").text()).toBe("Privacy");
    expect(w.text()).toContain("no cookies");
  });

  it("has the same privacy keys in both locales", () => {
    expect(Object.keys(de.privacy.sections)).toEqual(Object.keys(en.privacy.sections));
  });
});
