import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import audioDe from "@/views/admin/audio/locales/de.json";

const api = vi.hoisted(() => ({ approveDrafts: vi.fn() }));
vi.mock("@/api/admin/audio", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  audioApi: api,
}));

import AudioApproveDraftsCard from "@/views/admin/audio/AudioApproveDraftsCard.vue";

const wrappers: VueWrapper[] = [];

function mountCard(): VueWrapper {
  const i18n = adminI18n("de");
  i18n.global.mergeLocaleMessage("de", audioDe);
  const w = mount(AudioApproveDraftsCard, { global: { plugins: [i18n] } });
  wrappers.push(w);
  return w;
}

const by = (w: VueWrapper, id: string) => w.find(`[data-testid="audio-approve-drafts-${id}"]`);

afterEach(() => {
  while (wrappers.length) wrappers.pop()?.unmount();
  vi.clearAllMocks();
});

describe("AudioApproveDraftsCard", () => {
  it("counts first, approves only after confirmation and reports the result", async () => {
    api.approveDrafts.mockResolvedValueOnce({ count: 3, preview: true });
    api.approveDrafts.mockResolvedValueOnce({ count: 3, preview: false });
    const w = mountCard();
    await by(w, "count").trigger("click");
    await flushPromises();
    expect(api.approveDrafts).toHaveBeenLastCalledWith(true);
    expect(by(w, "found").text()).toBe("3 Entwürfe werden abgenommen.");
    await by(w, "confirm").trigger("click");
    await flushPromises();
    expect(api.approveDrafts).toHaveBeenLastCalledWith(false);
    expect(by(w, "result").text()).toBe("3 Entwürfe abgenommen.");
    expect(w.emitted("approved")).toHaveLength(1);
    expect(by(w, "count").exists()).toBe(true);
  });

  it("offers no confirmation without drafts and can be cancelled", async () => {
    api.approveDrafts.mockResolvedValueOnce({ count: 0, preview: true });
    const w = mountCard();
    await by(w, "count").trigger("click");
    await flushPromises();
    expect(by(w, "found").text()).toBe("Keine Entwürfe mit Text.");
    expect(by(w, "confirm").exists()).toBe(false);
    await by(w, "cancel").trigger("click");
    expect(by(w, "count").exists()).toBe(true);
    expect(api.approveDrafts).toHaveBeenCalledTimes(1);
  });

  it("shows an error when counting or approving fails", async () => {
    api.approveDrafts.mockRejectedValueOnce(new Error("x"));
    const w = mountCard();
    await by(w, "count").trigger("click");
    await flushPromises();
    expect(by(w, "error").text()).toBe("Abnehmen fehlgeschlagen.");
    api.approveDrafts.mockResolvedValueOnce({ count: 1, preview: true });
    api.approveDrafts.mockRejectedValueOnce(new Error("x"));
    await by(w, "count").trigger("click");
    await flushPromises();
    expect(by(w, "found").text()).toBe("Ein Entwurf wird abgenommen.");
    await by(w, "confirm").trigger("click");
    await flushPromises();
    expect(by(w, "error").exists()).toBe(true);
    expect(w.emitted("approved")).toBeUndefined();
  });
});
