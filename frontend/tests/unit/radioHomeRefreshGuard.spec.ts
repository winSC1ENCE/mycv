import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";
import {
  NO_REFRESH_CLASS,
  setRefreshBlocked,
  useRefreshGuard,
} from "@/radio/composables/useRefreshGuard";

const html = (): DOMTokenList => document.documentElement.classList;

afterEach(() => html().remove(NO_REFRESH_CLASS));

describe("setRefreshBlocked", () => {
  it("sets and clears the class on html", () => {
    setRefreshBlocked(true);
    expect(html().contains(NO_REFRESH_CLASS)).toBe(true);
    setRefreshBlocked(false);
    expect(html().contains(NO_REFRESH_CLASS)).toBe(false);
  });
});

describe("useRefreshGuard", () => {
  const harness = (blocked: ReturnType<typeof ref<boolean>>) =>
    mount(
      defineComponent({
        setup() {
          useRefreshGuard(blocked as never);
          return () => null;
        },
      }),
    );

  it("allows refresh on the plain home, blocks it while an overlay is open", async () => {
    const blocked = ref(false);
    const wrapper = harness(blocked);
    expect(html().contains(NO_REFRESH_CLASS)).toBe(false);
    blocked.value = true;
    await nextTick();
    expect(html().contains(NO_REFRESH_CLASS)).toBe(true);
    blocked.value = false;
    await nextTick();
    expect(html().contains(NO_REFRESH_CLASS)).toBe(false);
    wrapper.unmount();
  });

  it("starts blocked when an overlay is already open and cleans up on unmount", () => {
    const wrapper = harness(ref(true));
    expect(html().contains(NO_REFRESH_CLASS)).toBe(true);
    wrapper.unmount();
    expect(html().contains(NO_REFRESH_CLASS)).toBe(false);
  });
});
