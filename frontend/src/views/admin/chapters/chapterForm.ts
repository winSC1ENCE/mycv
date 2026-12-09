import type {
  AdminChapter,
  AdminChapterWrite,
  ChapterKind,
  DatePrecision,
} from "@/api/adminChapters";

export interface DateParts {
  year: string;
  month: string;
  day: string;
}

export interface ChapterDraft extends Omit<AdminChapterWrite, "start" | "end"> {
  id?: number;
  start: DateParts;
  end: DateParts;
  /** true = no end date, shown as "until today". */
  ongoing: boolean;
}

export const KINDS: ChapterKind[] = ["work", "education", "project", "milestone", "hobby"];
export const SUBTYPES: Record<ChapterKind, string[]> = {
  work: [],
  education: [],
  hobby: [],
  milestone: ["award", "transition", "other"],
  project: ["code", "woodwork"],
};

/** A milestone is a date, not a range: it has no end (the backend forces `end = null`). */
export const hasEnd = (kind: ChapterKind): boolean => kind !== "milestone";

export const emptyDate = (): DateParts => ({ year: "", month: "", day: "" });

export function newDraft(kind: ChapterKind = "work"): ChapterDraft {
  return {
    kind,
    subtype: "",
    title: "",
    title_de: "",
    short_title: "",
    short_title_de: "",
    organisation: "",
    location: "",
    start: emptyDate(),
    start_precision: "month",
    end: emptyDate(),
    end_precision: "month",
    ongoing: kind === "work" || kind === "hobby" || kind === "milestone",
    summary: "",
    summary_de: "",
    details: "",
    details_de: "",
    visibility: "public",
    technology_ids: [],
    url: "",
    repo_url: "",
    show_in_pdf: true,
    order: 0,
    is_published: true,
  };
}

export function parseIso(iso: string | null): DateParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? { year: m[1], month: String(Number(m[2])), day: String(Number(m[3])) } : emptyDate();
}

export function draftFromChapter(c: AdminChapter): ChapterDraft {
  return {
    ...newDraft(c.kind),
    ...c,
    start: parseIso(c.start),
    end: parseIso(c.end),
    ongoing: c.end === null || !hasEnd(c.kind),
  };
}

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

/**
 * Build ISO date from parts. Start: first day; end: last day
 * (contract: year -> 31.12., month -> last day of month).
 * Returns null when the parts are incomplete or invalid.
 */
export function toIso(p: DateParts, precision: DatePrecision, isEnd: boolean): string | null {
  const y = Number(p.year);
  if (!/^\d{4}$/.test(p.year.trim())) return null;
  let m = Number(p.month);
  let d = Number(p.day);
  if (precision === "year") {
    m = isEnd ? 12 : 1;
    d = isEnd ? 31 : 1;
  } else {
    if (!Number.isInteger(m) || m < 1 || m > 12) return null;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (precision === "month") d = isEnd ? last : 1;
    else if (!Number.isInteger(d) || d < 1 || d > last) return null;
  }
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** Client-side validation. Returns {field: message-key}; empty = valid. */
export function validateDraft(d: ChapterDraft): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!d.title.trim()) errs.title = "required";
  const startEmpty = !d.start.year.trim() && !d.start.month.trim() && !d.start.day.trim();
  const start = toIso(d.start, d.start_precision, false);
  if (startEmpty) {
    if (d.kind !== "hobby") errs.start = "required";
  } else if (!start) errs.start = "invalid";
  if (hasEnd(d.kind) && !d.ongoing) {
    const end = toIso(d.end, d.end_precision, true);
    if (!end) errs.end = "invalid";
    else if (start && end < start) errs.end = "beforeStart";
  }
  for (const f of ["url", "repo_url"] as const) {
    if (d[f].trim() && !/^https?:\/\//i.test(d[f].trim())) errs[f] = "url";
  }
  return errs;
}

export function draftToPayload(d: ChapterDraft): Partial<AdminChapterWrite> {
  const { id: _id, start, end, ongoing, ...rest } = d;
  void _id;
  const startEmpty = !start.year.trim() && !start.month.trim() && !start.day.trim();
  return {
    ...rest,
    subtype: SUBTYPES[d.kind].includes(d.subtype) ? d.subtype : "",
    start: startEmpty ? null : toIso(start, d.start_precision, false),
    end: ongoing || !hasEnd(d.kind) ? null : toIso(end, d.end_precision, true),
    end_precision: hasEnd(d.kind) ? d.end_precision : "month",
  };
}
