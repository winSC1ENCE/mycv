import type { MediaItem, MediaLicense } from "@/api/admin/media";

export type CreditField = "credit_author" | "credit_source_url" | "license_name" | "license_url";

export interface CreditValues {
  license: MediaLicense;
  credit_author: string;
  credit_source_url: string;
  license_name: string;
  license_url: string;
}

/** Licence choices (value, label) in the order of the backend (`apps/cv/licenses.py`). */
export const LICENSE_VALUES: readonly MediaLicense[] = [
  "own",
  "cc0",
  "cc-by-3.0",
  "cc-by-4.0",
  "cc-by-sa-3.0",
  "cc-by-sa-4.0",
  "pd",
  "other",
];

/** Licence URL that goes with a licence (empty for own, public domain and other). */
export const LICENSE_URLS: Record<MediaLicense, string> = {
  own: "",
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
  "cc-by-3.0": "https://creativecommons.org/licenses/by/3.0/",
  "cc-by-4.0": "https://creativecommons.org/licenses/by/4.0/",
  "cc-by-sa-3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "cc-by-sa-4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  pd: "",
  other: "",
};

/** True for an absolute http(s) URL (what the backend `URLField` accepts). */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Field errors of a credit, same rules as `credit_errors` in the backend: own images need
 * nothing; all others need author and source URL, `other` also licence name and URL. Filled
 * URLs must be http(s). Values are error codes (`required` or `url`), mapped to texts by the UI.
 */
export function creditErrors(c: CreditValues): Partial<Record<CreditField, "required" | "url">> {
  const errors: Partial<Record<CreditField, "required" | "url">> = {};
  const urlCheck = (field: "credit_source_url" | "license_url", needed: boolean): void => {
    const v = c[field].trim();
    if (!v) {
      if (needed) errors[field] = "required";
    } else if (!isHttpUrl(v)) {
      errors[field] = "url";
    }
  };
  if (c.license === "own") {
    urlCheck("credit_source_url", false);
    urlCheck("license_url", false);
    return errors;
  }
  if (!c.credit_author.trim()) errors.credit_author = "required";
  urlCheck("credit_source_url", true);
  if (c.license === "other") {
    if (!c.license_name.trim()) errors.license_name = "required";
    urlCheck("license_url", true);
  } else {
    urlCheck("license_url", false);
  }
  return errors;
}

/**
 * CSS `object-fit` of a tile: the chosen fit, or for `auto` an estimate of the backend rule
 * (contain for very wide or tall images, else cover; the backend also checks transparency).
 */
export function effectiveFit(
  item: Pick<MediaItem, "fit" | "width" | "height">,
): "cover" | "contain" {
  if (item.fit === "cover" || item.fit === "contain") return item.fit;
  const { width, height } = item;
  if (width && height) {
    const ratio = width / height;
    if (ratio > 2.5 || ratio < 0.4) return "contain";
  }
  return "cover";
}

/** `object-position` from a focal point (0..1). */
export function focalPosition(x: number | undefined, y: number | undefined): string {
  const clamp = (v: number | undefined): number => Math.min(1, Math.max(0, v ?? 0.5));
  return `${clamp(x) * 100}% ${clamp(y) * 100}%`;
}

/** Round a focal coordinate to 3 decimals and keep it in 0..1. */
export function clampFocal(v: number): number {
  return Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
}
