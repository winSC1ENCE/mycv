import { describe, expect, it } from "vitest";
import type { StackTech } from "@/api/admin/stack";
import {
  categoryOptions,
  filterTechs,
  isValidLanguage,
  nextOrder,
  normalizeCode,
  previewGroups,
  radioTechs,
} from "@/views/admin/stack/stackLogic";

function tech(id: number, name: string, over: Partial<StackTech> = {}): StackTech {
  return {
    id,
    name,
    slug: name.toLowerCase(),
    category: "",
    level: 3,
    order: id,
    show_in_radio: true,
    ...over,
  };
}

describe("stackLogic", () => {
  const list = [
    tech(1, "Python", { level: 5, category: "Languages" }),
    tech(2, "Docker", { level: 4, category: "Ops" }),
    tech(3, "Hidden", { level: 5, show_in_radio: false }),
    tech(4, "Rust", { level: 5, category: "Languages" }),
  ];

  it("keeps only radio technologies", () => {
    expect(radioTechs(list).map((x) => x.name)).toEqual(["Python", "Docker", "Rust"]);
  });

  it("filters by name and category, empty query keeps all", () => {
    expect(filterTechs(list, "  PY ").map((x) => x.id)).toEqual([1]);
    expect(filterTechs(list, "ops").map((x) => x.id)).toEqual([2]);
    expect(filterTechs(list, "")).toHaveLength(4);
    expect(filterTechs(list, "zzz")).toEqual([]);
  });

  it("lists distinct sorted categories without empties", () => {
    expect(categoryOptions([...list, tech(5, "X", { category: " Ops " })])).toEqual([
      "Languages",
      "Ops",
    ]);
  });

  it("groups the preview from level 5 down, radio only, in order", () => {
    expect(previewGroups(list)).toEqual([
      { level: 5, names: ["Python", "Rust"] },
      { level: 4, names: ["Docker"] },
    ]);
    expect(previewGroups([])).toEqual([]);
  });

  it("normalizes and validates language codes", () => {
    expect(normalizeCode("d-e1x")).toBe("DEX");
    expect(normalizeCode("abcdef")).toBe("ABC");
    expect(isValidLanguage("German", "DE")).toBe(true);
    expect(isValidLanguage("German", "D")).toBe(false);
    expect(isValidLanguage(" ", "DE")).toBe(false);
  });

  it("computes the next order", () => {
    expect(nextOrder([])).toBe(0);
    expect(nextOrder([{ order: 4 }, { order: 2 }])).toBe(5);
  });
});
