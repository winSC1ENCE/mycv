import type { DatePrecision } from "../types";
import { msg, type Lang } from "./text";

/** Frequency with one decimal: German comma, English point. */
export function dec(frequency: number, lang: Lang): string {
  const text = frequency.toFixed(1);
  return lang === "de" ? text.replace(".", ",") : text;
}

/** Parsed ISO date `YYYY-MM-DD`; `null` when malformed. */
export interface IsoDate {
  year: number;
  /** 1..12 */
  month: number;
  day: number;
}

export function parseIso(iso: string | null): IsoDate | null {
  if (iso === null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (m === null) return null;
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/**
 * Format a date by its precision (api-chapters.md): `year` shows only the year
 * (`1998`), `month` month name and year (`März 1998`), `day` the full date
 * (`4. März 1998` / `4 March 1998`).
 */
export function formatDate(iso: string, precision: DatePrecision, lang: Lang): string {
  const d = parseIso(iso);
  if (d === null) return iso;
  if (precision === "year") return String(d.year);
  const month = msg(lang, `months.${d.month - 1}`);
  if (precision === "month") return `${month} ${d.year}`;
  return lang === "de" ? `${d.day}. ${month} ${d.year}` : `${d.day} ${month} ${d.year}`;
}

/** Month index `year * 12 + (month - 1)`; the running month for `null` (until today). */
function monthIndex(d: IsoDate): number {
  return d.year * 12 + (d.month - 1);
}

/**
 * Number of calendar months from start to end, both inclusive (POC `monthsOf`).
 * `end = null` means today. `null` when the start is unknown.
 */
export function monthsBetween(start: string | null, end: string | null, now: Date): number | null {
  const a = parseIso(start);
  if (a === null) return null;
  const b = parseIso(end) ?? {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
  return Math.max(1, monthIndex(b) - monthIndex(a) + 1);
}

/** Duration text from months, with plural: `2 Jahre 3 Monate`, `5 months`. */
export function durationText(months: number, lang: Lang): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = msg(lang, "unit.year", {}, years);
  const m = msg(lang, "unit.month", {}, rest);
  if (years === 0) return m;
  return rest === 0 ? y : `${y} ${m}`;
}

/** Hero subtitle part `ca. N Min.` for `count` stations of `secondsEach` seconds. */
export function approxMinutes(count: number, secondsEach: number, lang: Lang): string {
  const n = Math.max(1, Math.round((count * secondsEach) / 60));
  return msg(lang, "approxMin", { n });
}
