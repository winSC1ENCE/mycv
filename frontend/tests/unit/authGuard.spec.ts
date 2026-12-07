import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const fetchMe = vi.fn();
vi.mock("@/api/auth", () => ({
  fetchMe: () => fetchMe(),
  login: vi.fn(),
  logout: vi.fn(),
}));

import { useAuthStore } from "@/stores/auth";

const user = { id: 1, username: "a", is_staff: true };

describe("auth store init", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchMe.mockReset();
  });

  it("requests the session only once for concurrent and later calls", async () => {
    fetchMe.mockResolvedValue(user);
    const auth = useAuthStore();
    await Promise.all([auth.init(), auth.init()]);
    await auth.init();
    expect(fetchMe).toHaveBeenCalledTimes(1);
    expect(auth.isAuthenticated).toBe(true);
  });

  it("stays anonymous when the session request fails", async () => {
    fetchMe.mockRejectedValue(new Error("401"));
    const auth = useAuthStore();
    await auth.init();
    expect(auth.isAuthenticated).toBe(false);
  });
});

describe("router guard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchMe.mockReset();
  });

  it("waits for init before deciding: valid session keeps the admin route", async () => {
    let resolveMe: (u: typeof user) => void = () => {};
    fetchMe.mockReturnValue(new Promise((r) => (resolveMe = r)));
    const { default: router } = await import("@/router");
    const nav = router.push("/admin/person");
    resolveMe(user);
    await nav;
    expect(router.currentRoute.value.fullPath).toBe("/admin/person");
  });

  it("redirects anonymous users to login with next", async () => {
    fetchMe.mockRejectedValue(new Error("401"));
    const { default: router } = await import("@/router");
    await router.push("/admin/chapters");
    expect(router.currentRoute.value.name).toBe("login");
    expect(router.currentRoute.value.query.next).toBe("/admin/chapters");
  });
});
