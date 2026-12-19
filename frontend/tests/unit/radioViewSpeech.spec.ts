import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";
import { createHead } from "@unhead/vue";
import { createMemoryHistory, createRouter } from "vue-router";
import en from "@/locales/en.json";
import de from "@/locales/de.json";
import poc from "@/radio/fixtures/poc-chapters.json";
import type * as ClipSpeechModule from "@/radio/audio/clipSpeech";
import type { RadioAudio } from "@/radio/types";

/** Fake audio element: records play/pause; `ended` is fired by the test. */
class FakeAudio extends EventTarget {
  src = "";
  preload = "auto";
  plays: string[] = [];
  pauses = 0;

  play(): Promise<void> {
    this.plays.push(this.src);
    return Promise.resolve();
  }

  pause(): void {
    this.pauses += 1;
  }

  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }

  load(): void {
    // nothing to load
  }
}

const shared = vi.hoisted(() => ({
  ports: [] as ClipSpeechModule.ClipSpeech[],
  elements: [] as EventTarget[],
}));

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({
  fetchCv: () => fetchCvMock(),
  getStoredAccessKey: () => "",
  storeAccessKey: () => undefined,
}));
// The real clip port with a fake element; the test keeps a handle on the port of the view.
vi.mock("@/radio/audio/clipSpeech", async (importOriginal) => {
  const real = await importOriginal<typeof ClipSpeechModule>();
  return {
    ...real,
    createClipSpeech: (deps: ClipSpeechModule.ClipSpeechDeps) => {
      const port = real.createClipSpeech({
        ...deps,
        createAudio: () => {
          const element = new FakeAudio();
          shared.elements.push(element);
          return element as unknown as HTMLAudioElement;
        },
      });
      shared.ports.push(port);
      return port;
    },
  };
});

import RadioView from "@/radio/views/RadioView.vue";
import { useRadioSoundStore } from "@/radio/stores/sound";

const AUDIO: RadioAudio = {
  show: true,
  timetravel: true,
  langs: ["de", "en"],
  stations: { role: { de: "/a/role-de.mp3", en: "/a/role-en.mp3" } },
  chapters: {},
  intro: {},
  outro: {},
};

function cv(): Record<string, unknown> {
  return {
    full_name: poc.person.full_name,
    title: poc.person.title,
    title_de: poc.person.title_de,
    tagline: poc.person.tagline,
    tagline_de: poc.person.tagline_de,
    email: "***@***.***",
    social_links: [],
    access_granted: false,
    chapters: poc.chapters.filter((c) => c.visibility === "public"),
    audio: AUDIO,
  };
}

function mountView(): ReturnType<typeof mount> {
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
      { path: "/datenschutz", name: "privacy", component: stub },
    ],
  });
  return mount(RadioView, {
    global: { plugins: [pinia, i18n, createHead(), router] },
    attachTo: document.body,
  });
}

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  shared.ports.length = 0;
  shared.elements.length = 0;
  fetchCvMock.mockReset();
  fetchCvMock.mockResolvedValue(cv());
});

describe("radio view: spoken track and the sound switch", () => {
  it("switching the sound off stops a playing clip and lets the show go on", async () => {
    const wrapper = mountView();
    await flushPromises();
    const sound = useRadioSoundStore();
    sound.gesture = true;
    const port = shared.ports.at(-1);
    expect(port).toBeDefined();
    let done = false;
    void port?.say("", "en", { kind: "station", id: "role" }).then(() => {
      done = true;
    });
    const element = shared.elements.at(-1) as FakeAudio | undefined;
    expect(element?.plays).toEqual(["/a/role-en.mp3"]);
    await flushPromises();
    expect(done).toBe(false);

    sound.setOn(false);
    await nextTick();
    await flushPromises();
    expect(element?.pauses).toBe(1);
    expect(element?.src).toBe("");
    expect(done).toBe(true);
    // Switching on again does not restart the stopped clip.
    sound.setOn(true);
    await nextTick();
    expect(element?.plays).toHaveLength(1);
    wrapper.unmount();
  });
});
