import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError, request } from "@/api/request";
import { fetchCv, storeAccessKey, clearAccessKey } from "@/api/client";
import { fetchMe, login, logout } from "@/api/auth";

type FetchArgs = [string, RequestInit];

function reply(status: number, body: string, type = "application/json"): Response {
  return new Response(body === "" ? null : body, {
    status,
    headers: body === "" ? {} : { "Content-Type": type },
  });
}

const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  clearAccessKey();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request", () => {
  it("parses JSON and sends cookies without a CSRF header on GET", async () => {
    fetchMock.mockResolvedValue(reply(200, '{"ok":true}'));
    document.cookie = "csrftoken=abc";
    await expect(request("GET", "/x/")).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/x/");
    expect(init.credentials).toBe("include");
    expect((init.headers as Record<string, string>)["X-CSRFToken"]).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends JSON body and the CSRF token on POST", async () => {
    fetchMock.mockResolvedValue(reply(200, "{}"));
    document.cookie = "csrftoken=abc";
    await request("POST", "/y/", { a: 1 });
    const init = fetchMock.mock.calls[0][1];
    const headers = init.headers as Record<string, string>;
    expect(headers["X-CSRFToken"]).toBe("abc");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe('{"a":1}');
  });

  it("returns undefined for an empty body", async () => {
    fetchMock.mockResolvedValue(reply(204, ""));
    await expect(request("POST", "/z/")).resolves.toBeUndefined();
  });

  it("throws HttpError with an axios-like response on non-2xx", async () => {
    fetchMock.mockResolvedValue(reply(429, '{"detail":"slow down"}'));
    const err = await request("POST", "/auth/login/", {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).response).toEqual({ status: 429, data: { detail: "slow down" } });
  });

  it("keeps a non-JSON error body as text", async () => {
    fetchMock.mockResolvedValue(reply(500, "boom", "text/plain"));
    const err = (await request("GET", "/x/").catch((e: unknown) => e)) as HttpError;
    expect(err.response.data).toBe("boom");
  });
});

describe("start page calls", () => {
  it("fetchCv adds the stored access key", async () => {
    fetchMock.mockResolvedValue(reply(200, "{}"));
    storeAccessKey("k 1");
    await fetchCv();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/cv/?key=k%201");
  });

  it("auth calls use the expected endpoints and methods", async () => {
    fetchMock.mockImplementation(async () => reply(200, '{"id":1}'));
    await login("u", "p");
    await logout();
    await fetchMe();
    expect(fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      "POST /api/auth/login/",
      "POST /api/auth/logout/",
      "GET /api/auth/me/",
    ]);
    expect(fetchMock.mock.calls[0][1].body).toBe('{"username":"u","password":"p"}');
  });

  it("fetchMe returns null for an anonymous 204 answer", async () => {
    fetchMock.mockResolvedValue(reply(204, ""));
    expect(await fetchMe()).toBeNull();
  });
});
