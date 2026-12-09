import { describe, expect, it } from "vitest";
import type { Skill, SkillCategory, Technology } from "@/api/types";
import { DEFAULT_PROFILE, profileFromSkillCategories } from "@/radio/core/profile";
import { buildRadioModel } from "@/radio/core/mapping";
import { languageRows, skillLevels } from "@/radio/player/cv/stationViews";

function tech(id: number, name: string, show: boolean): Technology {
  return { id, name, slug: name.toLowerCase(), category: "", order: id, show_in_radio: show };
}

function skill(id: number, name: string, level: number, technologies: Technology[]): Skill {
  return { id, name, name_de: "", level, technologies, order: id, show_in_pdf: true };
}

function category(id: number, name: string, skills: Skill[], nameDe = ""): SkillCategory {
  return { id, name, name_de: nameDe, slug: name.toLowerCase(), skills, order: id };
}

describe("profileFromSkillCategories", () => {
  it("falls back to the static profile without data", () => {
    expect(profileFromSkillCategories(undefined)).toEqual(DEFAULT_PROFILE);
    expect(profileFromSkillCategories([])).toEqual(DEFAULT_PROFILE);
  });

  it("falls back for the stack when no technology is flagged", () => {
    const p = profileFromSkillCategories([
      category(1, "Tools", [skill(1, "Dev", 5, [tech(1, "Git", false)])]),
    ]);
    expect(p.skills).toEqual(DEFAULT_PROFILE.skills);
  });

  it("shows flagged technologies only, level from the skill, highest wins, admin order", () => {
    const rust = tech(1, "Rust", true);
    const go = tech(2, "Go", true);
    const git = tech(3, "Git", false);
    const p = profileFromSkillCategories([
      category(1, "Programming", [
        skill(1, "Backend", 3, [go, rust, git]),
        skill(2, "Systems", 5, [rust]),
        skill(3, "Misc", 1, [tech(4, "Make", true)]),
      ]),
    ]);
    expect(p.skills).toEqual([
      { name: "Rust", level: 5 },
      { name: "Go", level: 3 },
      { name: "Make", level: 1 },
    ]);
    expect(skillLevels(p).map((l) => l.level)).toEqual([5, 3, 1]);
  });

  it("clamps levels into 1..5", () => {
    const p = profileFromSkillCategories([
      category(1, "A", [
        skill(1, "x", 9, [tech(1, "Up", true)]),
        skill(2, "y", 0, [tech(2, "Low", true)]),
      ]),
    ]);
    expect(p.skills.map((s) => s.level)).toEqual([5, 1]);
  });

  it("reads languages from the category Languages and excludes it from the stack", () => {
    const de: Skill = { ...skill(1, "German", 5, [tech(1, "Hidden", true)]), name_de: "Deutsch" };
    const p = profileFromSkillCategories([
      category(1, "Languages", [de, skill(2, "English", 4, []), skill(3, "Klingon", 2, [])]),
      category(2, "Tools", [skill(4, "Dev", 4, [tech(2, "Git", true)])]),
    ]);
    expect(p.skills).toEqual([{ name: "Git", level: 4 }]);
    expect(p.languages).toEqual([
      { code: "DE", de: "Deutsch", en: "German", level: 5, cefr: "C2" },
      { code: "EN", de: "English", en: "English", level: 4, cefr: "B2" },
      { code: "KL", de: "Klingon", en: "Klingon", level: 2, cefr: "A2" },
    ]);
    expect(languageRows("de", p)[0]?.name).toBe("Deutsch");
  });

  it("finds the languages category by its German name", () => {
    const p = profileFromSkillCategories([
      category(1, "Spoken", [skill(1, "French", 3, [])], "Languages"),
    ]);
    expect(p.languages[0]).toMatchObject({ code: "FR", cefr: "B1" });
  });

  it("feeds the preset teasers of the model", () => {
    const p = profileFromSkillCategories([
      category(1, "Tools", [skill(1, "Dev", 5, [tech(1, "Rust", true), tech(2, "Go", true)])]),
    ]);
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
