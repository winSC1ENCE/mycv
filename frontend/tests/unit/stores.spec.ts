import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useLocaleStore } from "@/stores/locale";

describe("stores", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it("locale toggles between en and de", () => {
    const store = useLocaleStore();
    expect(store.locale).toBe("en");
    store.toggle();
    expect(store.locale).toBe("de");
    store.set("en");
    expect(store.locale).toBe("en");
  });
});
