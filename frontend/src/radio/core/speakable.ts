import { msg, type Lang } from "./text";

/** Remove a trailing parenthesis from an organisation: `Name (USZ)` -> `Name`. */
export function stripParens(text: string): string {
  return text.replace(/\s*\([^)]*\)/g, "");
}

/**
 * Make a title readable as a sentence (port of POC `sp`): drops `(studies)`,
 * expands `B.Sc.`, `MAS`, `Sr.`, replaces ` / ` and moves a remaining
 * parenthesis behind a comma.
 */
export function speakable(text: string, lang: Lang): string {
  return text
    .replace(/\s*\(studies\)/, "")
    .replace(/B\.Sc\./, "Bachelor of Science")
    .replace(/^MAS /, "Master of Advanced Studies ")
    .replace(/Sr\./, "Senior")
    .replace(/\s\/\s/g, msg(lang, "speak.and"))
    .replace(/\s*\(([^)]*)\)/, ", $1")
    .replace(/T-SQL/, "T SQL");
}

/** Join items with commas and a final "and" (POC `spList`). */
export function speakList(items: readonly string[], lang: Lang): string {
  if (items.length < 2) return items.join("");
  return (
    items.slice(0, -1).join(msg(lang, "list.sep")) + msg(lang, "list.and") + items[items.length - 1]
  );
}
