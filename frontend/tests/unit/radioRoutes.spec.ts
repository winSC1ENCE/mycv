import { describe, expect, it } from "vitest";
import router from "@/router";

describe("router: radio is the start page", () => {
  it("maps / to the radio layout and keeps name home", () => {
    const r = router.resolve("/");
    expect(r.name).toBe("home");
    expect(r.meta.layout).toBe("radio");
  });

  it("serves the old start page at /classic without radio layout", () => {
    const r = router.resolve("/classic");
    expect(r.name).toBe("classic");
    expect(r.meta.layout).toBeUndefined();
  });

  it("redirects /radio to /", async () => {
    await router.push("/radio");
    expect(router.currentRoute.value.fullPath).toBe("/");
  });

  it("keeps /projects/:slug and /datenschutz", () => {
    expect(router.resolve("/projects/abc").name).toBe("project");
    expect(router.resolve("/datenschutz").name).toBe("privacy");
  });
});
