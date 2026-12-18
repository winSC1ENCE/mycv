import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, profileFromApi } from "@/radio/core/profile";
import { buildRadioModel } from "@/radio/core/mapping";
import { languageRows, skillLevels } from "@/radio/player/cv/stationViews";

describe("profileFromApi", () => {
  it("has no fallback: empty or missing data stays empty", () => {
    for (const p of [profileFromApi(undefined, undefined), profileFromApi([], [])]) {
      expect(p.skills).toEqual([]);
      expect(p.languages).toEqual([]);
      expect(p.summary).toEqual(DEFAULT_PROFILE.summary);
    }
  });

  it("sorts the stack by level descending, stable, and clamps levels", () => {
    const p = profileFromApi(
      [
        { name: "Go", level: 3 },
        { name: "Rust", level: 5 },
        { name: "Zig", level: 5 },
        { name: "Up", level: 9 },
        { name: "Low", level: 0 },
        { name: "NoLevel" },
      ],
      [],
    );
    expect(p.skills).toEqual([
      { name: "Rust", level: 5 },
      { name: "Zig", level: 5 },
      { name: "Up", level: 5 },
      { name: "Go", level: 3 },
      { name: "NoLevel", level: 3 },
      { name: "Low", level: 1 },
    ]);
    expect(skillLevels(p).map((l) => l.level)).toEqual([5, 3, 1]);
  });

  it("maps languages in admin order with CEFR pips and German fallback", () => {
    const p = profileFromApi(
      [],
      [
        { code: "de", name: "German", name_de: "Deutsch", cefr: "C2" },
        { code: "EN", name: "English", cefr: "B2" },
        { code: "FR", name: "French", name_de: "Franzoesisch" },
        { code: "IT", name: "Italian", cefr: "A1" },
      ],
    );
    expect(p.languages).toEqual([
      { code: "DE", de: "Deutsch", en: "German", level: 5, cefr: "C2" },
      { code: "EN", de: "English", en: "English", level: 4, cefr: "B2" },
      { code: "FR", de: "Franzoesisch", en: "French", level: 3, cefr: "B1" },
      { code: "IT", de: "Italian", en: "Italian", level: 1, cefr: "A1" },
    ]);
    expect(languageRows("de", p)[0]?.name).toBe("Deutsch");
  });

  it("maps an unknown CEFR value to three pips", () => {
    const p = profileFromApi([], [{ code: "XX", name: "X", cefr: "Z9" as "A1" }]);
    expect(p.languages[0]?.level).toBe(3);
  });

  it("feeds the preset teasers of the model", () => {
    const p = profileFromApi(
      [
        { name: "Rust", level: 5 },
        { name: "Go", level: 5 },
      ],
      [],
    );
    const model = buildRadioModel(
      {
        person: { full_name: "", title: "", title_de: "", tagline: "", tagline_de: "" },
        chapters: [],
        accessGranted: false,
      },
      "en",
      new Date(),
      p,
    );
    expect(model.stations.find((s) => s.id === "stack")?.teaser).toBe("Rust · Go");
  });
});
