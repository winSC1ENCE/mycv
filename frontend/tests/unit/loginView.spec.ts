import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

const push = vi.fn();
vi.mock("vue-router", () => ({
  useRouter: () => ({ push }),
  useRoute: () => ({ query: { next: "/admin/stack" } }),
  RouterLink: { template: "<a><slot /></a>" },
}));
const apiLogin = vi.hoisted(() => vi.fn());
vi.mock("@/api/auth", () => ({ login: apiLogin, logout: vi.fn(), fetchMe: vi.fn() }));

import LoginView from "@/views/LoginView.vue";

function mountView() {
  return mount(LoginView, {
    global: { mocks: { $t: (key: string) => key }, stubs: { RouterLink: true } },
  });
}

describe("LoginView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    push.mockReset();
    apiLogin.mockReset();
  });

  it("shows both required errors on an empty submit and does not log in", async () => {
    const w = mountView();
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(w.findAll(".error").map((e) => e.text())).toEqual([
      "Username is required",
      "Password is required",
    ]);
    expect(apiLogin).not.toHaveBeenCalled();
  });

  it("clears a field error when the field is edited", async () => {
    const w = mountView();
    await w.find("form").trigger("submit");
    await flushPromises();
    await w.find("#username").setValue("admin");
    expect(w.findAll(".error").map((e) => e.text())).toEqual(["Password is required"]);
  });

  it("logs in with valid values and follows next", async () => {
    apiLogin.mockResolvedValue({ username: "admin", is_staff: true });
    const w = mountView();
    await w.find("#username").setValue("admin");
    await w.find("#password").setValue("pw");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(apiLogin).toHaveBeenCalledWith("admin", "pw");
    expect(push).toHaveBeenCalledWith("/admin/stack");
  });

  it("shows the throttle message on 429", async () => {
    apiLogin.mockRejectedValue({ response: { status: 429 } });
    const w = mountView();
    await w.find("#username").setValue("admin");
    await w.find("#password").setValue("pw");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(w.find(".api-error").text()).toContain("Too many attempts");
  });
});
