import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import de from "@/locales/de.json";
import en from "@/locales/en.json";
import privacyDe from "@/radio/locales/privacy.de.json";
import privacyEn from "@/radio/locales/privacy.en.json";
import router from "@/router";
import { useLocaleStore } from "@/stores/locale";
import { useRadioThemeStore } from "@/radio/stores/theme";

vi.mock("@unhead/vue", () => ({ useHead: vi.fn() }));

import RadioPrivacyView from "@/radio/views/RadioPrivacyView.vue";

async function render(locale: "de" | "en") {
  const pinia = createPinia();
  setActivePinia(pinia);
  useLocaleStore().set(locale);
  const i18n = createI18n({ legacy: false, locale, messages: { de, en } });
  const testRouter = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: { template: "<div />" } },
      { path: "/datenschutz", name: "privacy", component: { template: "<div />" } },
    ],
  });
  await testRouter.push("/datenschutz");
  return mount(RadioPrivacyView, { global: { plugins: [pinia, i18n, testRouter] } });
}

describe("RadioPrivacyView", () => {
  beforeEach(() => window.localStorage.clear());

  it("renders all sections in German", async () => {
    const w = await render("de");
    expect(w.find("h1").text()).toBe("Datenschutz");
    expect(w.findAll("h2")).toHaveLength(6);
    expect(w.text()).toContain("keine Cookies");
    expect(w.text()).toContain("Hetzner");
  });

  it("renders English text", async () => {
    const w = await render("en");
    expect(w.find("h1").text()).toBe("Privacy");
    expect(w.text()).toContain("no cookies");
  });

  it("links back to the radio home", async () => {
    const w = await render("en");
    const back = w.get('[data-testid="radio-privacy-back"]');
    expect(back.attributes("href")).toBe("/");
    expect(back.text()).toBe("Back to home");
  });

  it("toggles the radio theme and the language", async () => {
    const w = await render("de");
    expect(w.get(".radio-root").attributes("data-radio-theme")).toBe("light");
    await w.get('[data-testid="radio-theme"]').trigger("click");
    expect(w.get(".radio-root").attributes("data-radio-theme")).toBe("dark");
    expect(useRadioThemeStore().theme).toBe("dark");
    await w.get('[data-testid="radio-lang"]').trigger("click");
    expect(w.find("h1").text()).toBe("Privacy");
  });

  it("has the same keys in both locale files", () => {
    expect(Object.keys(privacyDe.radioprivacy)).toEqual(Object.keys(privacyEn.radioprivacy));
    expect(Object.keys(privacyDe.radioprivacy.sections)).toEqual(
      Object.keys(privacyEn.radioprivacy.sections),
    );
  });

  it("serves /datenschutz in the radio layout", () => {
    const r = router.resolve("/datenschutz");
    expect(r.name).toBe("privacy");
    expect(r.meta.layout).toBe("radio");
  });
});
