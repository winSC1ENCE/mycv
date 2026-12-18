import { request } from "@/api/request";

/** One privacy section as shown on the page (language already resolved). */
export interface PrivacyBlock {
  key: string;
  title: string;
  /** Paragraphs, split at blank lines. */
  paragraphs: string[];
}

/** Public payload of `GET /api/privacy-sections/` (visible sections, in order). */
export interface PublicPrivacySection {
  key: string;
  title: string;
  title_de?: string;
  body?: string;
  body_de?: string;
  order?: number;
}

/** Keys of the static fallback texts (`locales/privacy.*.json`), in page order. */
export const STATIC_SECTION_KEYS = [
  "overview",
  "key",
  "logs",
  "hosting",
  "links",
  "credits",
  "contact",
  "legal",
] as const;

export async function fetchPrivacySections(): Promise<PublicPrivacySection[]> {
  return request<PublicPrivacySection[]>("GET", "/privacy-sections/");
}

/** Text of the current language; falls back to the other language when empty. */
function pick(en: string | undefined, de: string | undefined, locale: string): string {
  const own = ((locale === "de" ? de : en) ?? "").trim();
  return own || ((locale === "de" ? en : de) ?? "").trim();
}

/** Split a body at blank lines into non-empty paragraphs. */
export function paragraphsOf(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
}

/** Resolve API sections for one language. */
export function blocksFromApi(rows: PublicPrivacySection[], locale: string): PrivacyBlock[] {
  return rows.map((r) => ({
    key: r.key,
    title: pick(r.title, r.title_de, locale),
    paragraphs: paragraphsOf(pick(r.body, r.body_de, locale)),
  }));
}
