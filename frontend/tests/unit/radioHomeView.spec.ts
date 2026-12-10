import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";
import { createHead } from "@unhead/vue";
import { createMemoryHistory, createRouter } from "vue-router";
import en from "@/locales/en.json";
import de from "@/locales/de.json";
import poc from "@/radio/fixtures/poc-chapters.json";
import { TID, presetId } from "@/radio/testids";

const fetchCvMock = vi.fn();
const storeKeyMock = vi.fn();
let storedKey = "";
vi.mock("@/api/client", () => ({
  fetchCv: () => fetchCvMock(),
  getStoredAccessKey: () => storedKey,
  storeAccessKey: (k: string) => {
    storedKey = k;
    storeKeyMock(k);
  },
}));

import RadioView from "@/radio/views/RadioView.vue";
import { useLocaleStore } from "@/stores/locale";
import { accessKeyStatus } from "@/composables/useAccessKey";

function cv(granted: boolean): Record<string, unknown> {
  return {
    full_name: poc.person.full_name,
    title: poc.person.title,
    title_de: poc.person.title_de,
    tagline: poc.person.tagline,
    tagline_de: poc.person.tagline_de,
    email: "***@***.***",
    public_email: poc.person.email,
    social_links: [],
    access_granted: granted,
    chapters: poc.chapters.filter((c) => granted || c.visibility === "public"),
  };
}

function mountView(): { wrapper: VueWrapper; i18n: ReturnType<typeof createI18n> } {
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
  return { wrapper, i18n: i18n as never };
}

const tid = (w: VueWrapper, id: string) => w.get(`[data-testid="${id}"]`);

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  storedKey = "";
  fetchCvMock.mockReset();
  storeKeyMock.mockReset();
  fetchCvMock.mockResolvedValue(cv(false));
  accessKeyStatus.value = "none";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("home view", () => {
  it("draws every box as a skeleton first, then fills them (no v-if in the flow)", async () => {
    let release: (v: Record<string, unknown>) => void = () => undefined;
    fetchCvMock.mockReturnValue(new Promise((r) => (release = r)));
    const { wrapper } = mountView();
    await flushPromises();
    expect(tid(wrapper, TID.start).attributes("aria-disabled")).toBe("true");
    expect(wrapper.get(".app").attributes("aria-busy")).toBe("true");
    expect(wrapper.findAll(".pc")).toHaveLength(6);
    expect(wrapper.findAll(".skel").length).toBeGreaterThan(6);
    expect(wrapper.get('[role="status"]').text()).toBe("Loading chapters");
    release(cv(false));
    await flushPromises();
    expect(tid(wrapper, TID.start).attributes("aria-disabled")).toBeUndefined();
    expect(wrapper.get(".app").attributes("aria-busy")).toBe("false");
    expect(wrapper.findAll(".skel")).toHaveLength(0);
    expect(wrapper.findAll(".pc")).toHaveLength(6);
    wrapper.unmount();
  });

  it("renders the POC home: brand, radio, heroes, presets with test ids", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.get("h1").text()).toBe("CV Radio bynico.ch");
    expect(wrapper.findAll("main")).toHaveLength(0);
    expect(tid(wrapper, TID.root).attributes("data-radio-theme")).toMatch(/light|dark/);
    expect(wrapper.get(".freq").text()).toContain("87.5");
    expect(wrapper.get(".rds span").attributes("data-text")).toBe(
      "RADIO BYNICO.CH  *  press a key or drag the dial",
    );
    expect(wrapper.get(".sig").attributes("aria-label")).toBe("Signal 0/5");
    expect(tid(wrapper, TID.start).text()).toContain("Start the show");
    expect(tid(wrapper, TID.start).text()).toContain("approx. 1 min");
    expect(tid(wrapper, TID.start).text()).toContain("6 stations");
    expect(tid(wrapper, TID.heroTimeline).text()).toContain("Time Travel Podcast");
    expect(tid(wrapper, TID.heroTimeline).text()).toContain("15 episodes");
    expect(tid(wrapper, TID.heroTimeline).text()).toContain("1984");
    expect(tid(wrapper, TID.heroTimeline).find("svg.arr").exists()).toBe(true);
    expect(tid(wrapper, TID.heroTimeline).text()).not.toContain(String.fromCharCode(0x2192));
    for (const id of ["role", "stack", "exp", "edu", "lang", "contact"]) {
      expect(wrapper.find(`[data-testid="${presetId(id)}"]`).exists()).toBe(true);
    }
    expect(tid(wrapper, presetId("role")).text()).toContain("P1");
    expect(tid(wrapper, presetId("role")).text()).toContain("90.1");
    expect(tid(wrapper, TID.onAir).classes()).not.toContain("on");
    for (const id of [TID.lang, TID.theme, TID.sound, TID.keyOpen, TID.footer]) {
      expect(wrapper.find(`[data-testid="${id}"]`).exists()).toBe(true);
    }
    // The key button lives in the header tools group, not in the presets label row.
    expect(wrapper.find(`.tools [data-testid="${TID.keyOpen}"]`).exists()).toBe(true);
    expect(wrapper.find(`.lbl [data-testid="${TID.keyOpen}"]`).exists()).toBe(false);
    expect(wrapper.html()).not.toContain("v-html");
    wrapper.unmount();
  });

  it("freezes the page only while mounted", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(document.documentElement.classList.contains("radio-lock")).toBe(true);
    expect(document.body.classList.contains("radio-lock")).toBe(true);
    wrapper.unmount();
    expect(document.documentElement.classList.contains("radio-lock")).toBe(false);
    expect(document.body.classList.contains("radio-lock")).toBe(false);
  });

  it("switches language (DE button carries radio-lang in EN), RDS back to idle", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
      ],
    });
    const { wrapper, i18n } = mountView();
    await flushPromises();
    await tid(wrapper, presetId("exp")).trigger("click");
    await vi.advanceTimersByTimeAsync(700);
    expect(wrapper.get(".sname").text()).toBe("Experience");
    expect(wrapper.get(".rds span").attributes("data-text")).toContain("The experience");
    expect(wrapper.get(".freq").text()).toContain("97.3");
    const switcher = tid(wrapper, TID.lang);
    expect(switcher.text()).toBe("DE");
    await switcher.trigger("click");
    expect(useLocaleStore().locale).toBe("de");
    expect((i18n.global.locale as unknown as { value: string }).value).toBe("de");
    expect(tid(wrapper, TID.start).text()).toContain("Sendung starten");
    expect(wrapper.get(".sname").text()).toBe("Erfahrung");
    expect(wrapper.get(".freq").text()).toContain("97,3");
    expect(wrapper.get(".rds span").attributes("data-text")).toBe(
      "RADIO BYNICO.CH  *  Taste drücken oder Skala ziehen",
    );
    expect(tid(wrapper, TID.lang).text()).toBe("EN");
    expect(tid(wrapper, "radio-lang-de").attributes("aria-pressed")).toBe("true");
    expect(wrapper.get(".presets").attributes("aria-label")).toBe("Stationen");
    wrapper.unmount();
  });

  it("tunes by preset: needle sweeps 520 ms, then the name and RDS appear; a second click wins", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
      ],
    });
    const { wrapper } = mountView();
    await flushPromises();
    await tid(wrapper, presetId("role")).trigger("click");
    await vi.advanceTimersByTimeAsync(100);
    await tid(wrapper, presetId("contact")).trigger("click");
    expect(wrapper.get(".sname").text()).toBe("");
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.get(".sname").text()).toBe("");
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.get(".sname").text()).toBe("Contact");
    expect(wrapper.get(".freq").text()).toContain("106.3");
    expect(wrapper.get(".nd").attributes("style")).toContain("translateX(");
    wrapper.unmount();
  });

  it("toggles the radio theme without touching data-theme", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    const root = tid(wrapper, TID.root);
    const before = root.attributes("data-radio-theme");
    await tid(wrapper, TID.theme).trigger("click");
    expect(root.attributes("data-radio-theme")).not.toBe(before);
    expect(document.documentElement.dataset.theme).toBeUndefined();
    wrapper.unmount();
  });

  it("toggles the sound switch", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(tid(wrapper, TID.sound).attributes("aria-pressed")).toBe("true");
    await tid(wrapper, TID.sound).trigger("click");
    expect(tid(wrapper, TID.sound).attributes("aria-pressed")).toBe("false");
    expect(tid(wrapper, TID.sound).attributes("aria-label")).toBe(
      "Sound: off. Activate to turn on",
    );
    wrapper.unmount();
  });

  it("tools menu (phones): toggles, closes on Escape, outside tap and when the key opens", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    const menu = tid(wrapper, TID.toolsMenu);
    const tools = wrapper.get(".tools");
    expect(menu.attributes("aria-expanded")).toBe("false");
    expect(menu.attributes("aria-controls")).toBe("radio-tools-tray");
    expect(menu.attributes("aria-label")).toBe("Settings");
    await menu.trigger("click");
    expect(menu.attributes("aria-expanded")).toBe("true");
    expect(menu.attributes("aria-label")).toBe("Close settings");
    expect(tools.classes()).toContain("open");
    // a tap inside the tray keeps it open
    tid(wrapper, TID.theme).element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await nextTick();
    expect(tools.classes()).toContain("open");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(tools.classes()).not.toContain("open");
    await menu.trigger("click");
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await nextTick();
    expect(tools.classes()).not.toContain("open");
    await menu.trigger("click");
    await tid(wrapper, TID.keyOpen).trigger("click");
    expect(tools.classes()).not.toContain("open");
    expect(tid(wrapper, TID.keyDialog).attributes("open")).toBeDefined();
    wrapper.unmount();
  });

  it("rejects a wrong key (rollback) and unlocks with a valid one", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    await tid(wrapper, TID.keyOpen).trigger("click");
    const dialog = tid(wrapper, TID.keyDialog);
    expect(dialog.attributes("open")).toBeDefined();
    await wrapper.get("#radio-key-input").setValue("nope");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("#radio-key-error").text()).toBe("Wrong key. Try again.");
    expect(storeKeyMock).toHaveBeenLastCalledWith("");
    expect(dialog.attributes("open")).toBeDefined();
    fetchCvMock.mockResolvedValue(cv(true));
    await wrapper.get("#radio-key-input").setValue("good");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(storeKeyMock).toHaveBeenLastCalledWith("good");
    expect(dialog.attributes("open")).toBeUndefined();
    expect(tid(wrapper, TID.heroTimeline).text()).toContain("22 episodes");
    expect(tid(wrapper, TID.keyOpen).attributes("aria-pressed")).toBe("true");
    wrapper.unmount();
  });

  it("reports a failing key check as an error", async () => {
    vi.stubEnv("PROD", true); // production: no fixture fallback, a failing request is an error
    const { wrapper } = mountView();
    await flushPromises();
    await tid(wrapper, TID.keyOpen).trigger("click");
    fetchCvMock.mockRejectedValue(new Error("down"));
    await wrapper.get("#radio-key-input").setValue("x");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("#radio-key-error").text()).toContain("could not be checked");
    expect(storeKeyMock).toHaveBeenLastCalledWith("");
    wrapper.unmount();
  });

  it("shows the key notice as a toast and closes it", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(wrapper.find(`[data-testid="${TID.keyNotice}"]`).exists()).toBe(false);
    accessKeyStatus.value = "invalid";
    await flushPromises();
    const notice = tid(wrapper, TID.keyNotice);
    expect(notice.classes()).toContain("toast");
    expect(notice.text()).toContain("invalid or expired");
    await tid(wrapper, TID.keyNoticeClose).trigger("click");
    expect(wrapper.find(`[data-testid="${TID.keyNotice}"]`).exists()).toBe(false);
    accessKeyStatus.value = "valid";
    await flushPromises();
    expect(tid(wrapper, TID.keyNotice).text()).toContain("accepted");
    wrapper.unmount();
  });

  it("announces a load error as a toast; the boxes stay as a skeleton", async () => {
    vi.stubEnv("PROD", true);
    fetchCvMock.mockRejectedValue(new Error("down"));
    const { wrapper } = mountView();
    await flushPromises();
    const toast = wrapper.get(".toast.bad");
    expect(toast.attributes("role")).toBe("alert");
    expect(toast.text()).toContain("could not be loaded");
    expect(wrapper.findAll(".pc")).toHaveLength(6);
    expect(wrapper.findAll(".skel").length).toBeGreaterThan(6);
    expect(tid(wrapper, TID.start).attributes("aria-disabled")).toBe("true");
    await toast.get("button").trigger("click");
    expect(wrapper.find(".toast.bad").exists()).toBe(false);
    wrapper.unmount();
  });

  it("footer has privacy and mail links, no classic link", async () => {
    const { wrapper } = mountView();
    await flushPromises();
    expect(tid(wrapper, TID.footerPrivacy).attributes("href")).toBe("/datenschutz");
    expect(wrapper.find(`[data-testid="${TID.footerClassic}"]`).exists()).toBe(false);
    expect(tid(wrapper, TID.footerMail).attributes("href")).toBe(`mailto:${poc.person.email}`);
    wrapper.unmount();
  });
});
