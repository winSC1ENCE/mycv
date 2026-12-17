import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import poc from "@/radio/fixtures/poc-chapters.json";
import { episodeSeq } from "@/radio/core/mapping";
import { createController } from "@/radio/core/controller";
import { FakeClock } from "@/radio/core/clock";
import { noopFx, noopSpeech } from "@/radio/player/ports";
import { useLocaleStore } from "@/stores/locale";

const fetchCvMock = vi.fn();
vi.mock("@/api/client", () => ({ fetchCv: () => fetchCvMock() }));

import { useRadioChaptersStore } from "@/radio/stores/chapters";

function body(granted: boolean): Record<string, unknown> {
  return {
    full_name: "Test",
    title: "T",
    title_de: "T",
    tagline: "",
    tagline_de: "",
    email: "***@***.***",
    public_email: "a@example.org",
    social_links: [],
    access_granted: granted,
    chapters: poc.chapters.filter((c) => granted || c.visibility === "public"),
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  localStorage.clear();
  fetchCvMock.mockReset();
});

describe("chapters store model", () => {
  it("builds the model in the current language", async () => {
    fetchCvMock.mockResolvedValue(body(false));
    const store = useRadioChaptersStore();
    await store.load();
    expect(store.model.episodes).toHaveLength(15);
    expect(store.model.lang).toBe("en");
    expect(store.model.stations[0]?.name).toBe("Role");
    useLocaleStore().set("de");
    expect(store.model.stations[0]?.name).toBe("Rolle");
    expect(store.model.stations[5]?.line).toContain("E-Mail");
  });

  it("maps the radio text of the person, empty when the API omits it (#159)", async () => {
    fetchCvMock.mockResolvedValue({ ...body(false), radio_summary: "Builds platforms." });
    const store = useRadioChaptersStore();
    await store.load();
    expect(store.person.radio_summary).toBe("Builds platforms.");
    expect(store.person.radio_summary_de).toBe("");
  });

  it("keeps the current chapter when the key unlocks the data", async () => {
    fetchCvMock.mockResolvedValueOnce(body(false));
    const store = useRadioChaptersStore();
    await store.load();
    const clock = new FakeClock();
    const rendered: number[] = [];
    const ctl = createController({
      clock,
      fx: noopFx,
      speech: noopSpeech,
      onRender: (i) => rendered.push(i),
    });
    const before = episodeSeq(store.model.episodes);
    const current = before[3]?.id;
    ctl.dispatch({
      type: "OPEN",
      mode: "time",
      seq: before,
      index: 3,
      auto: true,
      reduce: false,
      y0: store.model.axis.y0,
      nowYear: 2026,
    });
    fetchCvMock.mockResolvedValueOnce(body(true));
    await store.load();
    const after = episodeSeq(store.model.episodes);
    expect(after).toHaveLength(22);
    const token = ctl.state.token;
    ctl.dispatch({ type: "DATA_CHANGED", seq: after });
    expect(after[ctl.state.index]?.id).toBe(current);
    expect(ctl.state.token).toBe(token);
    expect(ctl.state.out).toBe(false);
    ctl.dispatch({ type: "LEAVE" });
    expect(clock.pending).toBe(0);
  });

  it("never persists chapter data or signed URLs", async () => {
    const withMedia = body(true);
    (withMedia.chapters as { media: unknown[] }[])[0]?.media.push({
      id: 1,
      role: "cover",
      kind: "image",
      url: "https://media.example.org/signed?sig=abc",
      alt_text: "",
    });
    fetchCvMock.mockResolvedValue(withMedia);
    const store = useRadioChaptersStore();
    await store.load();
    await store.reloadForMedia();
    const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(stored).not.toContain("signed");
    expect(stored).not.toContain("sig=");
  });
});

describe("fixture stays out of production code", () => {
  it("is loaded by dynamic import only", () => {
    const api = readFileSync(join(__dirname, "../../src/radio/api.ts"), "utf-8");
    expect(api).not.toMatch(/^import .*fixtures/m);
    expect(api).toMatch(/await import\("\.\/fixtures\/chapters\.json"\)/);
    for (const f of ["core/mapping.ts", "stores/chapters.ts", "media.ts", "chapters.ts"]) {
      expect(readFileSync(join(__dirname, "../../src/radio", f), "utf-8")).not.toMatch(
        /from "\.\.?\/(\.\.\/)?fixtures/,
      );
    }
  });
});
