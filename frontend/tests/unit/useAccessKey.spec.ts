import { describe, expect, it, vi, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

// Mock vue-router before any imports that use it
const replaceMock = vi.fn();
const isReadyMock = vi.fn(() => Promise.resolve());
vi.mock("vue-router", () => ({
  useRouter: () => ({ replace: replaceMock, isReady: isReadyMock }),
}));

// Mock the cv store
const loadMock = vi.fn(() => Promise.resolve());
const storeState: { cv: { access_granted: boolean } | null; error: string | null } = {
  cv: null,
  error: null,
};
vi.mock("@/stores/cv", () => ({
  useCvStore: () => ({
    load: loadMock,
    get cv() {
      return storeState.cv;
    },
    get error() {
      return storeState.error;
    },
  }),
}));

// Mock localStorage via the client module
vi.mock("@/api/client", () => ({
  storeAccessKey: vi.fn((key: string) => localStorage.setItem("mycv:access_key", key)),
  getStoredAccessKey: vi.fn(() => localStorage.getItem("mycv:access_key")),
  clearAccessKey: vi.fn(() => localStorage.removeItem("mycv:access_key")),
}));

import {
  accessKeyStatus,
  removeKeyFromAddressBar,
  stripKeyFromSearch,
  useAccessKey,
} from "@/composables/useAccessKey";

function setLocationSearch(search: string): void {
  // jsdom exposes window.location.search as writable via Object.defineProperty
  Object.defineProperty(window, "location", {
    writable: true,
    value: { ...window.location, search },
  });
}

describe("useAccessKey", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    replaceMock.mockReset();
    loadMock.mockReset();
    loadMock.mockImplementation(() => Promise.resolve());
    storeState.cv = null;
    storeState.error = null;
    accessKeyStatus.value = "none";
    isReadyMock.mockClear();
    setLocationSearch("");
  });

  it("stores the key and reloads cv when ?key is present", async () => {
    setLocationSearch("?key=TOKEN_ABC");
    useAccessKey();
    expect(localStorage.getItem("mycv:access_key")).toBe("TOKEN_ABC");
    expect(loadMock).toHaveBeenCalledOnce();
    await isReadyMock.mock.results[0]?.value;
    expect(replaceMock).toHaveBeenCalledWith({ query: {} });
  });

  it("strips the key from the URL but preserves other query params", async () => {
    setLocationSearch("?key=XYZ&foo=bar");
    useAccessKey();
    await isReadyMock.mock.results[0]?.value;
    expect(replaceMock).toHaveBeenCalledWith({ query: { foo: "bar" } });
  });

  it("does nothing when there is no key in the query", () => {
    setLocationSearch("");
    useAccessKey();
    expect(loadMock).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("mycv:access_key")).toBeNull();
  });

  it("does nothing when key is an empty string", () => {
    setLocationSearch("?key=");
    useAccessKey();
    expect(loadMock).not.toHaveBeenCalled();
  });

  it("removes the key from the address bar with history.replaceState", () => {
    setLocationSearch("?key=SECRET&foo=bar");
    const spy = vi.spyOn(window.history, "replaceState");
    useAccessKey();
    expect(spy).toHaveBeenCalledOnce();
    expect(String(spy.mock.calls[0]?.[2])).not.toContain("SECRET");
    expect(String(spy.mock.calls[0]?.[2])).toContain("foo=bar");
    spy.mockRestore();
  });

  it("marks a granted key as valid and keeps it", async () => {
    storeState.cv = { access_granted: true };
    setLocationSearch("?key=GOOD");
    useAccessKey();
    await loadMock.mock.results[0]?.value;
    await Promise.resolve();
    expect(accessKeyStatus.value).toBe("valid");
    expect(localStorage.getItem("mycv:access_key")).toBe("GOOD");
  });

  it("marks an expired or invalid key and clears it from localStorage", async () => {
    storeState.cv = { access_granted: false };
    setLocationSearch("?key=OLD");
    useAccessKey();
    await loadMock.mock.results[0]?.value;
    await Promise.resolve();
    expect(accessKeyStatus.value).toBe("invalid");
    expect(localStorage.getItem("mycv:access_key")).toBeNull();
  });

  it("keeps the key and the status on a load error", async () => {
    storeState.error = "Network Error";
    setLocationSearch("?key=KEEP");
    useAccessKey();
    await loadMock.mock.results[0]?.value;
    await Promise.resolve();
    expect(accessKeyStatus.value).toBe("none");
    expect(localStorage.getItem("mycv:access_key")).toBe("KEEP");
  });

  it("swallows a rejected load", async () => {
    loadMock.mockImplementation(() => Promise.reject(new Error("x")));
    setLocationSearch("?key=K");
    expect(() => useAccessKey()).not.toThrow();
    await Promise.resolve();
    expect(accessKeyStatus.value).toBe("none");
  });
});

describe("stripKeyFromSearch", () => {
  it("drops key and keeps other params", () => {
    expect(stripKeyFromSearch("?key=a&x=1")).toBe("?x=1");
    expect(stripKeyFromSearch("?key=a")).toBe("");
    expect(stripKeyFromSearch("")).toBe("");
  });
});

describe("removeKeyFromAddressBar", () => {
  it("keeps path and hash", () => {
    Object.defineProperty(window, "location", {
      writable: true,
      value: { pathname: "/p", search: "?key=a", hash: "#h" },
    });
    const spy = vi.spyOn(window.history, "replaceState");
    removeKeyFromAddressBar();
    expect(spy.mock.calls[0]?.[2]).toBe("/p#h");
    spy.mockRestore();
  });
});
