const baseURL = import.meta.env.VITE_API_BASE ?? "/api";
const TIMEOUT_MS = 10_000;
const SAFE_METHODS = ["GET", "HEAD", "OPTIONS", "TRACE"];

/**
 * Error of a non-2xx response. `response` has the same shape as an axios error, so callers
 * (`LoginView`, `extractApiError`, `fieldErrorsOf`) read status and body the same way.
 */
export class HttpError extends Error {
  readonly response: { status: number; data: unknown };

  constructor(status: number, data: unknown) {
    super(`Request failed with status code ${status}`);
    this.name = "HttpError";
    this.response = { status, data };
  }
}

/**
 * Small JSON request on `fetch` for the calls of the start page (CV, session, login), so the
 * initial bundle does not need axios. Sends cookies, the CSRF token on unsafe methods and
 * times out after 10 s like the axios instance in `http.ts`.
 */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (!SAFE_METHODS.includes(method.toUpperCase())) {
    const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    if (match) headers["X-CSRFToken"] = match[1];
  }
  const response = await fetch(`${baseURL}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  let data: unknown = text;
  if (text !== "" && (response.headers.get("Content-Type") ?? "").includes("json")) {
    data = JSON.parse(text);
  }
  if (!response.ok) throw new HttpError(response.status, data);
  return (text === "" ? undefined : data) as T;
}
