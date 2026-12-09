import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";

vi.mock("@/api/client", () => ({
  fetchCv: () => Promise.resolve({ full_name: "N", active_funny_theme: "power" }),
  getStoredAccessKey: () => null,
  storeAccessKey: () => undefined,
  clearAccessKey: () => undefined,
}));

import App from "@/App.vue";
import { useThemeStore } from "@/stores/theme";

const Page = defineComponent({ template: "<div />" });

async function mountAt(path: string) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: Page, meta: { layout: "radio" } },
      { path: "/classic", name: "classic", component: Page },
    ],
  });
  await router.push(path);
  await router.isReady();
  const i18n = createI18n({ legacy: false, locale: "en", missingWarn: false, fallbackWarn: false });
  const wrapper = mount(App, {
    global: {
      plugins: [pinia, router, i18n],
      stubs: { FunBubbles: { template: "<i class='bubbles' />" }, EasterEggButton: true },
    },
  });
  await flushPromises();
  useThemeStore().setTheme("power");
  await flushPromises();
  return wrapper;
}

describe("App with an active fun theme (#124)", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it("shows nothing of the fun theme on a radio route", async () => {
    const wrapper = await mountAt("/");
    expect(useThemeStore().theme).toBe("power");
    expect(wrapper.find(".bubbles").exists()).toBe(false);
    expect(wrapper.findComponent({ name: "EasterEggButton" }).exists()).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("normal");
  });

  it("keeps the fun theme in the classic layout", async () => {
    const wrapper = await mountAt("/classic");
    expect(wrapper.find(".bubbles").exists()).toBe(true);
    expect(wrapper.findComponent({ name: "EasterEggButton" }).exists()).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("power");
  });
});
