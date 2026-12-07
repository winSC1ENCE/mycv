import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import fixture from "@/radio/fixtures/chapters.json";
import type { Chapter } from "@/radio/types";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({ fetchCv: () => fetchCvMock() }));

import { loadRadioData } from "@/radio/api";
import { useRadioChaptersStore } from "@/radio/stores/chapters";
import { useRadioPlayerStore } from "@/radio/stores/player";
import { RADIO_THEME_KEY, useRadioThemeStore } from "@/radio/stores/theme";

const chapters = fixture.chapters as unknown as Chapter[];

function cvResponse(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    full_name: "Test Person",
    title: "T",
    title_de: "TD",
    tagline: "G",
    tagline_de: "GD",
    access_granted: false,
    chapters,
    ...over,
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  fetchCvMock.mockReset();
  localStorage.clear();
});

describe("loadRadioData", () => {
  it("uses the API chapters", async () => {
    fetchCvMock.mockResolvedValue(cvResponse());
    const data = await loadRadioData();
    expect(data.source).toBe("api");
    expect(data.person.full_name).toBe("Test Person");
    expect(data.chapters).toHaveLength(chapters.length);
  });

  it("falls back to the fixture outside production when chapters are missing", async () => {
    fetchCvMock.mockResolvedValue(cvResponse({ chapters: undefined }));
    expect((await loadRadioData()).source).toBe("fixture");
  });

  it("falls back to the fixture outside production when the request fails", async () => {
    fetchCvMock.mockRejectedValue(new Error("down"));
    const data = await loadRadioData();
    expect(data.source).toBe("fixture");
    expect(data.accessGranted).toBe(false);
  });

  it("does not use the fixture in production", async () => {
    vi.stubEnv("PROD", true);
    try {
      fetchCvMock.mockRejectedValue(new Error("down"));
      await expect(loadRadioData()).rejects.toThrow("down");
      fetchCvMock.mockResolvedValue(cvResponse({ chapters: undefined }));
      await expect(loadRadioData()).rejects.toThrow("no chapters");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("chapters store", () => {
  it("shows only public chapters without access, all with access", async () => {
    fetchCvMock.mockResolvedValue(cvResponse());
    const store = useRadioChaptersStore();
    await store.load();
    expect(store.chapters.every((c) => c.visibility === "public")).toBe(true);
    expect(store.locked).toBe(true);
    expect(store.lanes).not.toContain("project");

    fetchCvMock.mockResolvedValue(cvResponse({ access_granted: true }));
    await store.load();
    expect(store.chapters).toHaveLength(chapters.length);
    expect(store.lanes).toEqual(["work", "education", "hobby", "project", "milestone"]);
    expect(store.byLane.work.map((c) => c.id)).toEqual([1, 2, 3]);
  });

  it("filters key chapters client-side even if the server sent them", async () => {
    fetchCvMock.mockResolvedValue(cvResponse({ access_granted: false }));
    const store = useRadioChaptersStore();
    await store.load();
    expect(store.chapters.some((c) => c.visibility === "key")).toBe(false);
  });

  it("records an error and clears loading", async () => {
    vi.stubEnv("PROD", true);
    try {
      fetchCvMock.mockRejectedValue(new Error("boom"));
      const store = useRadioChaptersStore();
      await store.load();
      expect(store.error).toBe("boom");
      expect(store.loading).toBe(false);
      fetchCvMock.mockRejectedValue("x");
      await store.load();
      expect(store.error).toBe("Failed to load");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("player store", () => {
  async function ready(access = false) {
    fetchCvMock.mockResolvedValue(cvResponse({ access_granted: access }));
    await useRadioChaptersStore().load();
    return useRadioPlayerStore();
  }

  it("starts idle, starts at the first station and ignores unknown stations", async () => {
    const player = await ready();
    expect(player.current).toBeNull();
    expect(player.index).toBe(-1);
    player.select("project");
    expect(player.current).toBeNull();
    player.start();
    expect(player.current).toBe("work");
    expect(player.index).toBe(0);
  });

  it("steps forward and back with wrap-around", async () => {
    const player = await ready();
    expect(player.stations).toEqual(["work", "education", "hobby", "milestone"]);
    player.prev();
    expect(player.current).toBe("milestone");
    player.next();
    expect(player.current).toBe("work");
    player.next();
    expect(player.current).toBe("education");
    player.stop();
    expect(player.current).toBeNull();
    player.next();
    expect(player.current).toBe("work");
  });

  it("drops a station that disappears", async () => {
    const player = await ready(true);
    player.select("project");
    expect(player.current).toBe("project");
    await ready(false);
    expect(player.current).toBeNull();
  });

  it("does nothing without stations", () => {
    const player = useRadioPlayerStore();
    player.start();
    player.next();
    expect(player.current).toBeNull();
  });
});

describe("theme store", () => {
  it("toggles and persists under its own key", async () => {
    const store = useRadioThemeStore();
    const before = store.theme;
    store.toggle();
    await Promise.resolve();
    expect(store.theme).not.toBe(before);
    expect(localStorage.getItem(RADIO_THEME_KEY)).toBe(store.theme);
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("reads a stored value", () => {
    localStorage.setItem(RADIO_THEME_KEY, "dark");
    setActivePinia(createPinia());
    expect(useRadioThemeStore().theme).toBe("dark");
  });
});
