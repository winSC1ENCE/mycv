import type {
  AdminChapter,
  AdminChapterPatch,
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
  /** `updated_at` of the loaded record: the version token sent back when saving (#162). */
  updated_at?: string;
  /** Payload as loaded; only fields that differ from it are sent when editing. */
  baseline?: Partial<AdminChapterWrite>;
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
    visibility: "private",
    technology_ids: [],
    url: "",
    repo_url: "",
    show_in_pdf: true,
    order: 0,
  };
}

export function parseIso(iso: string | null): DateParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? { year: m[1], month: String(Number(m[2])), day: String(Number(m[3])) } : emptyDate();
}

export function draftFromChapter(c: AdminChapter): ChapterDraft {
  const base = newDraft(c.kind);
  const source = c as unknown as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  // Only the writable fields of a draft: slug, media, certificates and the like stay out.
  for (const key of Object.keys(base)) if (key in source) fields[key] = source[key];
  const draft: ChapterDraft = {
    ...base,
    ...(fields as Partial<ChapterDraft>),
    id: c.id,
    updated_at: c.updated_at,
    start: parseIso(c.start),
    end: parseIso(c.end),
    ongoing: c.end === null || !hasEnd(c.kind),
  };
  draft.baseline = draftToPayload(draft);
  return draft;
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
  if (!d.title.trim() && !d.title_de.trim()) errs.title = "required";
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
  const { id: _id, updated_at: _at, baseline: _base, start, end, ongoing, ...rest } = d;
  void _id;
  void _at;
  void _base;
  const startEmpty = !start.year.trim() && !start.month.trim() && !start.day.trim();
  return {
    ...rest,
    // The API needs the English title; a German-only chapter reuses it until English exists.
    title: d.title.trim() ? d.title : d.title_de,
    subtype: SUBTYPES[d.kind].includes(d.subtype) ? d.subtype : "",
    start: startEmpty ? null : toIso(start, d.start_precision, false),
    end: ongoing || !hasEnd(d.kind) ? null : toIso(end, d.end_precision, true),
    end_precision: hasEnd(d.kind) ? d.end_precision : "month",
  };
}

/**
 * PATCH body for an existing chapter: only the fields that changed since the draft was loaded
 * (a form that was left open must not write back values it never touched), plus the version
 * token `expected_updated_at`. Without a baseline every field is sent.
 */
export function draftToPatch(d: ChapterDraft): AdminChapterPatch {
  const full = draftToPayload(d);
  const base = d.baseline;
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(full)) {
    if (!base || JSON.stringify(value) !== JSON.stringify((base as Record<string, unknown>)[key])) {
      changed[key] = value;
    }
  }
  const patch: AdminChapterPatch = changed;
  if (d.updated_at) patch.expected_updated_at = d.updated_at;
  return patch;
}

/** A German text exists but its English counterpart does not (the list shows "EN fehlt"). */
export const missingEn = (c: Pick<AdminChapter, "title" | "title_de" | "summary" | "summary_de">) =>
  (c.title_de.trim() !== "" && c.title.trim() === "") ||
  (c.summary_de.trim() !== "" && c.summary.trim() === "");

/** Mirror of `missingEn` for German. */
export const missingDe = (c: Pick<AdminChapter, "title" | "title_de" | "summary" | "summary_de">) =>
  (c.title.trim() !== "" && c.title_de.trim() === "") ||
  (c.summary.trim() !== "" && c.summary_de.trim() === "");

/** Display title: German first, then English (the admin works in German). */
export const chapterTitle = (c: Pick<AdminChapter, "title" | "title_de">): string =>
  c.title_de.trim() || c.title.trim();

/** "03.2019", "2019" or "04.03.2019" for an ISO date by precision. */
export function formatDate(iso: string | null, precision: DatePrecision): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "";
  if (precision === "year") return m[1];
  if (precision === "month") return `${m[2]}.${m[1]}`;
  return `${m[3]}.${m[2]}.${m[1]}`;
}
