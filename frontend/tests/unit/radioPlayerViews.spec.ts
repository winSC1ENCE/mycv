import { describe, expect, it } from "vitest";
import poc from "@/radio/fixtures/poc-chapters.json";
import { buildRadioModel } from "@/radio/core/mapping";
import {
  contactView,
  eduRows,
  expRows,
  isSafeContactUrl,
  languageRows,
  personSummary,
  roleView,
  skillLevels,
} from "@/radio/player/cv/stationViews";
import type { Chapter, RadioPerson } from "@/radio/types";

const NOW = new Date(2026, 11, 7);
const person = poc.person as unknown as RadioPerson;
const chapters = poc.chapters as unknown as Chapter[];
const model = (lang: "de" | "en", granted = true) =>
  buildRadioModel({ person, chapters, accessGranted: granted }, lang, NOW);

describe("experience rows", () => {
  it("lists the five main positions, newest first, with duration and share", () => {
    const rows = expRows(model("de"), "de");
    expect(rows.map((r) => r.title)).toEqual([
      "Sr. Data-Platform Engineer",
      "Senior Data Engineer",
      "Applikationsentwickler",
      "Solution Developer",
      "Projektleiter",
    ]);
    expect(rows[0]).toMatchObject({ from: "2023", to: "heute", ongoing: true });
    expect(rows[1]).toMatchObject({ from: "2021", to: "2023", ongoing: false });
    expect(rows.find((r) => r.title === "Applikationsentwickler")?.share).toBe(1);
    expect(rows[0]?.durationText).toBe("3 Jahre 2 Monate");
  });

  it("leaves out short engagements and work without organisation", () => {
    const ids = expRows(model("en"), "en").map((r) => r.id);
    expect(ids).not.toContain(5); // part-time jobs, no organisation
    expect(ids).not.toContain(17); // three months
  });

  it("is the same without access key (work chapters are public)", () => {
    expect(expRows(model("en", false), "en")).toHaveLength(5);
  });
});

describe("education rows", () => {
  it("degrees first, then short courses, newest first; organisation named once", () => {
    const rows = eduRows(model("de"));
    expect(rows.map((r) => r.years)).toEqual(["2018-2021", "2009-2012", "2001-2008", "2023"]);
    expect(rows[0]?.label).toBe("MAS Data Science, Berner Fachhochschule");
    expect(rows[3]?.label).toBe("Python Institute PCAP Associate");
  });
});

describe("role view", () => {
  it("builds the person line, summary, facts and the current position", () => {
    const view = roleView(model("de"), person, "de", NOW);
    expect(view.kicker).toBe("Nicolas Mischler, Senior Data-Platform Engineer");
    expect(view.headline).toContain("Data Engineer");
    expect(view.summary).toContain("Senior Data-Platform Engineer");
    expect(view.years).toEqual({ count: 14, since: "2012" });
    expect(view.stationCount).toBe(5);
    expect(view.degree).toEqual({ value: "MAS", label: "Data Science" });
    expect(view.now).toEqual({
      title: "Sr. Data-Platform Engineer",
      organisation: "Universitätsspital Zürich (USZ)",
      since: "November 2023",
    });
  });

  it("uses the English summary and date", () => {
    const view = roleView(model("en"), person, "en", NOW);
    expect(view.summary).toContain("Senior data platform engineer");
    expect(view.now?.since).toBe("November 2023");
  });

  it("takes the summary from the admin per language, static text when empty (#159)", () => {
    const own = { ...person, radio_summary: "Builds platforms.", radio_summary_de: "  " };
    expect(roleView(model("en"), own, "en", NOW).summary).toBe("Builds platforms.");
    // blank German text falls back to the static German summary
    expect(roleView(model("de"), own, "de", NOW).summary).toContain(
      "Senior Data-Platform Engineer",
    );
    expect(personSummary({ ...own, radio_summary_de: " Baut. " }, "de")).toBe("Baut.");
    expect(personSummary(person, "en")).toBeNull();
  });

  it("copes with a person and chapters without data", () => {
    const empty = buildRadioModel(
      { person: { ...person, tagline: "" }, chapters: [], accessGranted: false },
      "en",
      NOW,
    );
    const view = roleView(empty, person, "en", NOW);
    expect(view.years).toBeNull();
    expect(view.degree).toBeNull();
    expect(view.now).toBeNull();
    expect(view.stationCount).toBe(0);
  });
});

describe("stack, languages, contact", () => {
  it("groups skills by level 5, 4, 3", () => {
    const levels = skillLevels();
    expect(levels.map((l) => l.level)).toEqual([5, 4, 3]);
    expect(levels[0]?.skills.map((s) => s.name)).toContain("Python");
    expect(levels[2]?.skills.map((s) => s.name)).toEqual(["Kubernetes"]);
  });

  it("names the languages in the current language", () => {
    expect(languageRows("de")[1]).toMatchObject({ name: "Englisch", cefr: "B2", level: 4 });
    expect(languageRows("en")[1]?.name).toBe("English");
  });

  it("offers only mailto and http(s) targets", () => {
    expect(isSafeContactUrl("https://example.org/x")).toBe(true);
    expect(isSafeContactUrl("mailto:a@example.org")).toBe(true);
    expect(isSafeContactUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeContactUrl("tel:+410000")).toBe(false);
    const view = contactView(
      {
        ...person,
        email: " a@example.org ",
        links: [
          { label: "Web", url: "https://example.org" },
          { label: "Bad", url: "javascript:alert(1)" },
          { label: "Phone", url: "tel:+41" },
        ],
      },
      "E-Mail",
    );
    expect(view.links).toEqual([
      { label: "E-Mail", href: "mailto:a@example.org" },
      { label: "Web", href: "https://example.org" },
    ]);
    expect(contactView({ ...person, email: "", links: [] }, "E-Mail").links).toEqual([]);
  });
});
