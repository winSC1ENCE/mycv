import { describe, expect, it } from "vitest";
import router from "@/router";

describe("router: radio is the start page", () => {
  it("maps / to the radio layout and keeps name home", () => {
    const r = router.resolve("/");
    expect(r.name).toBe("home");
    expect(r.meta.layout).toBe("radio");
  });

  it("redirects /classic to /", async () => {
    await router.push("/classic");
    expect(router.currentRoute.value.fullPath).toBe("/");
  });

  it("redirects /radio to /", async () => {
    await router.push("/radio");
    expect(router.currentRoute.value.fullPath).toBe("/");
  });

  it("keeps /datenschutz and drops /projects/:slug", () => {
    expect(router.resolve("/projects/abc").name).toBe("not-found");
    expect(router.resolve("/datenschutz").name).toBe("privacy");
  });
});
