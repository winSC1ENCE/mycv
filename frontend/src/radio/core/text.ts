/**
 * Minimal message lookup on the `radiodomain` JSON files, usable without Vue.
 * The JSON files stay the single source for the UI (`vue-i18n`) and the core.
 */
import domainDe from "../locales/domain.de.json";
import domainEn from "../locales/domain.en.json";

export type Lang = "de" | "en";

type Node = string | readonly string[] | { readonly [key: string]: Node };

const CATALOG: Record<Lang, Node> = {
  de: domainDe.radiodomain as Node,
  en: domainEn.radiodomain as Node,
};

/**
 * Plural choice with the `vue-i18n` rule for two choices: index 0 for exactly 1,
 * index 1 for every other count (including 0).
 */
function choose(message: string, count: number | undefined): string {
  if (count === undefined || !message.includes("|")) return message;
  const parts = message.split("|").map((p) => p.trim());
  return (count === 1 ? parts[0] : parts[1]) ?? message;
}

/**
 * Look up `path` (dot separated, e.g. `lane.work`) in the domain messages.
 *
 * @param lang Language.
 * @param path Message path; array entries are addressed by index (`months.0`).
 * @param params Values for `{name}` placeholders.
 * @param count Count for the plural form of `a | b` messages.
 * @returns The text, or the path itself when unknown (visible in tests).
 */
export function msg(
  lang: Lang,
  path: string,
  params: Record<string, string | number> = {},
  count?: number,
): string {
  let node: Node | undefined = CATALOG[lang];
  for (const part of path.split(".")) {
    if (typeof node !== "object" || node === null) return path;
    node = (node as { readonly [key: string]: Node })[part];
  }
  if (typeof node !== "string") return path;
  const all: Record<string, string | number> =
    count === undefined ? params : { n: count, ...params };
  return choose(node, count).replace(/\{(\w+)\}/g, (_, key: string) => String(all[key] ?? ""));
}
