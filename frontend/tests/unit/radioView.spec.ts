import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import { createHead } from "@unhead/vue";
import { createMemoryHistory, createRouter } from "vue-router";
import en from "@/locales/en.json";
import de from "@/locales/de.json";
import fixture from "@/radio/fixtures/chapters.json";

const fetchCvMock = vi.fn();
const storeKeyMock = vi.fn();
vi.mock("@/api/client", () => ({
  fetchCv: () => fetchCvMock(),
  getStoredAccessKey: () => "",
  storeAccessKey: (k: string) => storeKeyMock(k),
}));

import RadioView from "@/radio/views/RadioView.vue";
import { useLocaleStore } from "@/stores/locale";
import { accessKeyStatus } from "@/composables/useAccessKey";

function cv(granted: boolean): Record<string, unknown> {
  return {
    ...fixture.person,
    access_granted: granted,
    chapters: fixture.chapters,
  };
}

function mountView() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const i18n = createI18n({
    legacy: false,
    locale: "en",
    fallbackLocale: "en",
    messages: { en, de },
  });
  const stub = { template: "<div />" };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: stub },
      { path: "/classic", name: "classic", component: stub },
      { path: "/datenschutz", name: "privacy", component: stub },
    ],
  });
  const wrapper = mount(RadioView, {
    global: { plugins: [pinia, i18n, createHead(), router] },
    attachTo: document.body,
  });
  return { wrapper, i18n };
}

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  fetchCvMock.mockReset();
  storeKeyMock.mockReset();
  fetchCvMock.mockResolvedValue(cv(false));
  accessKeyStatus.value = "none";
});

describe("RadioView", () => {
  it("renders name, title, stations and only public chapters", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.find("h1").text()).toBe("Nicolas Mischler");
    expect(wrapper.text()).toContain("Senior Data Engineer");
    const lanes = wrapper.findAll(".radio-station").map((b) => b.attributes("data-lane"));
    expect(lanes).toEqual(["work", "education", "hobby", "milestone"]);
    expect(wrapper.find('[data-testid="radio-hero-key"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="radio-root"]').attributes("data-radio-theme")).toMatch(
      /light|dark/,
    );
    wrapper.unmount();
  });

  it("starts the broadcast, announces the station and steps", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.find("[aria-live]").text()).toContain("Pick a station");
    await wrapper.get('[data-testid="radio-start"]').trigger("click");
    expect(wrapper.get("[aria-live]").text()).toContain("Station 1 of 4: Work");
    expect(wrapper.findAll(".radio-chapter").length).toBe(3);
    expect(wrapper.get(".radio-chapter__range").text()).toBe("11/2023 - present");
    await wrapper.get('[data-testid="radio-next"]').trigger("click");
    expect(wrapper.get("[aria-live]").text()).toContain("Station 2 of 4: Education");
    await wrapper.get('[data-testid="radio-prev"]').trigger("click");
    expect(wrapper.get("[aria-live]").text()).toContain("Work");
    await wrapper.get('[data-testid="radio-stop"]').trigger("click");
    expect(wrapper.find(".radio-panel").exists()).toBe(false);
    wrapper.unmount();
  });

  it("selects a station by click and by arrow keys", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    await wrapper.get('[data-lane="hobby"]').trigger("click");
    expect(wrapper.get('[data-lane="hobby"]').attributes("aria-current")).toBe("true");
    await wrapper.get(".radio-stations__list").trigger("keydown", { key: "ArrowRight" });
    expect(wrapper.get('[data-lane="milestone"]').attributes("aria-current")).toBe("true");
    await wrapper.get(".radio-stations__list").trigger("keydown", { key: "ArrowLeft" });
    expect(wrapper.get('[data-lane="hobby"]').attributes("aria-current")).toBe("true");
    await wrapper.get(".radio-stations__list").trigger("keydown", { key: "Tab" });
    expect(wrapper.get('[data-lane="hobby"]').attributes("tabindex")).toBe("0");
    expect(wrapper.get('[data-lane="work"]').attributes("tabindex")).toBe("-1");
    wrapper.unmount();
  });

  it("switches to German and shows hobby chapters without start", async () => {
    const { wrapper, i18n } = mountView();
    await flushPromises();
    await wrapper.get('[data-testid="radio-lang"]').trigger("click");
    expect(useLocaleStore().locale).toBe("de");
    expect(i18n.global.locale.value).toBe("de");
    await wrapper.get('[data-lane="hobby"]').trigger("click");
    const text = wrapper.get(".radio-panel").text();
    expect(text).toContain("Fussball");
    expect(text).toContain("Fotografie");
    expect(wrapper.get(".radio-panel").text()).toContain("bis heute");
    expect(wrapper.text()).toContain("Hobby");
    wrapper.unmount();
  });

  it("toggles the radio theme without touching data-theme", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    const root = wrapper.get('[data-testid="radio-root"]');
    const before = root.attributes("data-radio-theme");
    await wrapper.get('[data-testid="radio-theme"]').trigger("click");
    expect(root.attributes("data-radio-theme")).not.toBe(before);
    expect(document.documentElement.dataset.theme).toBeUndefined();
    wrapper.unmount();
  });

  it("rejects a wrong key and unlocks key chapters with a valid one", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    await wrapper.get('[data-testid="radio-key-open"]').trigger("click");
    await flushPromises();
    expect(wrapper.get("dialog").attributes("open")).toBeDefined();
    await wrapper.get("#radio-key-input").setValue("bad");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("#radio-key-error").text()).toContain("not valid");
    expect(storeKeyMock).toHaveBeenLastCalledWith("");

    fetchCvMock.mockResolvedValue(cv(true));
    await wrapper.get("#radio-key-input").setValue("good");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(storeKeyMock).toHaveBeenCalledWith("good");
    expect(wrapper.find("dialog").attributes("open")).toBeUndefined();
    expect(wrapper.findAll(".radio-station").length).toBe(5);
    expect(wrapper.find('[data-testid="radio-hero-key"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("closes the dialog on cancel and ignores empty keys", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    await wrapper.get('[data-testid="radio-hero-key"]').trigger("click");
    await flushPromises();
    await wrapper.get("form").trigger("submit");
    expect(storeKeyMock).not.toHaveBeenCalled();
    await wrapper.get("form .radio-btn:not(.radio-btn--primary)").trigger("click");
    await flushPromises();
    expect(wrapper.find("dialog").attributes("open")).toBeUndefined();
    wrapper.unmount();
  });

  it("reports a key check failure", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    await wrapper.get('[data-testid="radio-key-open"]').trigger("click");
    await flushPromises();
    vi.stubEnv("PROD", true);
    fetchCvMock.mockRejectedValue(new Error("net"));
    await wrapper.get("#radio-key-input").setValue("k");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    vi.unstubAllEnvs();
    expect(wrapper.get("#radio-key-error").text()).toContain("could not be checked");
    wrapper.unmount();
  });

  it("shows an error when loading fails in production", async () => {
    vi.stubEnv("PROD", true);
    fetchCvMock.mockRejectedValue(new Error("down"));
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("could not be loaded");
    vi.unstubAllEnvs();
    wrapper.unmount();
  });

  it("shows the fixture notice and an empty state without chapters", async () => {
    fetchCvMock.mockRejectedValue(new Error("down"));
    const first = mountView();
    await flushPromises();
    expect(first.wrapper.find('[data-testid="radio-fixture"]').exists()).toBe(true);
    first.wrapper.unmount();

    fetchCvMock.mockResolvedValue({ ...cv(false), chapters: [] });
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.text()).toContain("No chapters available");
    expect(wrapper.get('[data-testid="radio-start"]').attributes("disabled")).toBeDefined();
    wrapper.unmount();
  });

  it("shows a dismissible notice for an invalid key, in DE and EN", async () => {
    accessKeyStatus.value = "invalid";
    const { wrapper } = mountView();
    await flushPromises();
    const notice = wrapper.get('[data-testid="radio-key-notice"]');
    expect(notice.attributes("role")).toBe("status");
    expect(notice.text()).toContain("invalid or has expired");
    await wrapper.get('[data-testid="radio-lang"]').trigger("click");
    expect(wrapper.get('[data-testid="radio-key-notice"]').text()).toContain("abgelaufen");
    await wrapper.get('[data-testid="radio-key-notice-close"]').trigger("click");
    expect(wrapper.find('[data-testid="radio-key-notice"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("shows no notice without a key and a positive one for a valid key", async () => {
    const first = mountView();
    await flushPromises();
    expect(first.wrapper.find('[data-testid="radio-key-notice"]').exists()).toBe(false);
    accessKeyStatus.value = "valid";
    await flushPromises();
    expect(first.wrapper.get('[data-testid="radio-key-notice"]').text()).toContain("accepted");
    first.wrapper.unmount();
  });

  it("footer links to privacy and classic site, mail only as mailto", async () => {
    fetchCvMock.mockResolvedValue({
      ...cv(false),
      email: "a@example.org",
      phone: "000",
      address: "street",
      social_links: [
        { id: 1, platform: "x", label: "Profile", url: "https://example.org/p", order: 1 },
        { id: 2, platform: "y", label: "Bad", url: "javascript:alert(1)", order: 2 },
      ],
    });
    const { wrapper } = mountView();
    await flushPromises();
    const footer = wrapper.get('[data-testid="radio-footer"]');
    expect(footer.get('[data-testid="radio-privacy"]').attributes("href")).toBe("/datenschutz");
    expect(footer.get('[data-testid="radio-classic"]').attributes("href")).toBe("/classic");
    expect(footer.get('[data-testid="radio-mail"]').attributes("href")).toBe(
      "mailto:a@example.org",
    );
    expect(footer.text()).toContain("Profile");
    expect(footer.text()).not.toContain("Bad");
    expect(footer.text()).not.toContain("000");
    expect(footer.text()).not.toContain("street");
    wrapper.unmount();
  });
});
