import type { StackTech } from "@/api/admin/stack";

/** Radio-station group: technologies of one level, in admin order. */
export interface PreviewGroup {
  level: number;
  names: string[];
}

/** Technologies shown in the radio station "Stack". */
export function radioTechs(techs: readonly StackTech[]): StackTech[] {
  return techs.filter((tech) => tech.show_in_radio);
}

/** Case-insensitive search in name and category; an empty query keeps everything. */
export function filterTechs(techs: readonly StackTech[], query: string): StackTech[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...techs];
  return techs.filter(
    (tech) => tech.name.toLowerCase().includes(q) || tech.category.toLowerCase().includes(q),
  );
}

/** Distinct non-empty categories, sorted, as suggestions for the category field. */
export function categoryOptions(techs: readonly StackTech[]): string[] {
  const set = new Set<string>();
  for (const tech of techs) {
    const category = tech.category.trim();
    if (category) set.add(category);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Preview of the radio station: groups from level 5 down to 1, only levels in use. */
export function previewGroups(techs: readonly StackTech[]): PreviewGroup[] {
  const groups: PreviewGroup[] = [];
  for (let level = 5; level >= 1; level -= 1) {
    const names = radioTechs(techs)
      .filter((tech) => tech.level === level)
      .map((tech) => tech.name);
    if (names.length) groups.push({ level, names });
  }
  return groups;
}

/** Upper-case a language code and keep letters only (2-3 are valid). */
export function normalizeCode(value: string): string {
  return value
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase()
    .slice(0, 3);
}

/** A language is valid with an English name and a 2-3 letter code. */
export function isValidLanguage(name: string, code: string): boolean {
  return name.trim() !== "" && /^[A-Z]{2,3}$/.test(code);
}

/** Next `order` value after the existing ones. */
export function nextOrder(items: readonly { order: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.order), -1) + 1;
}
