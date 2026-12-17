import type { AxiosError } from "axios";

export function extractApiError(err: unknown, fallback = "Save failed."): string {
  const detail = (err as AxiosError<Record<string, unknown> | string>)?.response?.data;
  if (!detail) return fallback;
  if (typeof detail === "string") return detail;
  if (typeof detail === "object") {
    return Object.entries(detail)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
      .join("; ");
  }
  return fallback;
}

/**
 * True for the 409 of the backend's optimistic lock (`code: "stale_update"`, #162): the record
 * was changed after the form loaded it.
 */
export function isStaleUpdate(err: unknown): boolean {
  const resp = (err as AxiosError<{ code?: string }>)?.response;
  return resp?.status === 409 && resp.data?.code === "stale_update";
}
