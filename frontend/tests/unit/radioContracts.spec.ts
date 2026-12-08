import { describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import { registerAllRadioMessages } from "@/radio/i18n";
import { noopFx, noopSpeech } from "@/radio/player/ports";
import { STATIONS, formatFrequency, stationPos } from "@/radio/stations";
import { TID, laneId, presetId } from "@/radio/testids";
import de from "@/radio/locales/domain.de.json";
import deHome from "@/radio/locales/home.de.json";

describe("radio contracts", () => {
  it("registers all namespaces and is repeatable", () => {
    const i18n = createI18n({ legacy: false, locale: "de", messages: { de: {}, en: {} } });
    registerAllRadioMessages(i18n.global);
    registerAllRadioMessages(i18n.global);
    const keys = Object.keys(i18n.global.getLocaleMessage("de"));
    for (const ns of ["radiodomain", "radiohome", "radioplayer", "radiotime", "radiomedia"]) {
      expect(keys).toContain(ns);
    }
    expect(Object.keys(de)).toEqual(["radiodomain"]);
    expect(Object.keys(deHome)).toEqual(["radiohome"]);
  });

  it("has six stations with the POC scale", () => {
    expect(STATIONS.map((s) => s.frequency)).toEqual([90.1, 93.7, 97.3, 100.9, 103.5, 106.3]);
    expect(stationPos(87.5)).toBe(0);
    expect(stationPos(108)).toBe(1);
    expect(formatFrequency(90.1, "de")).toBe("90,1");
    expect(formatFrequency(90.1, "en")).toBe("90.1");
  });

  it("builds test ids", () => {
    expect(presetId("exp")).toBe("radio-preset-exp");
    expect(laneId("work")).toBe("radio-tl-lane-work");
    expect(TID.root).toBe("radio-root");
  });

  it("no-op ports do nothing and speech resolves", async () => {
    const spy = vi.fn();
    noopFx.onTune();
    noopFx.onChapterChange({ auto: true, quiet: false });
    noopFx.warpStart();
    noopFx.warpStop();
    noopFx.pause();
    noopFx.leave();
    noopFx.sigDip();
    noopSpeech.stop();
    noopSpeech.pause();
    noopSpeech.resume();
    await expect(noopSpeech.say("x", "de")).resolves.toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });
});
