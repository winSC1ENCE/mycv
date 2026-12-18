import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import { isConflictError, useAutosave } from "@/composables/useAutosave";
import { resetSaveStatus, useSaveStatus } from "@/composables/useSaveStatus";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  applyAdminPalette,
  useAdminPalette,
  type AdminPalette,
} from "@/composables/useAdminPalette";
import { resetAdminTheme, useAdminTheme } from "@/composables/useAdminTheme";
import UndoToast from "@/components/admin/ui/UndoToast.vue";

function host<T>(setup: () => T) {
  let result!: T;
  const w = mount(
    defineComponent({
      setup() {
        result = setup();
        return () => h("div");
      },
    }),
  );
  return { w, get: () => result };
}

describe("useAutosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSaveStatus();
  });
  afterEach(() => vi.useRealTimers());

  it("saves the latest value once after 700 ms of quiet", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { get } = host(() => useAutosave<number>(save));
    get().schedule(1);
    await vi.advanceTimersByTimeAsync(600);
    get().schedule(2);
    await vi.advanceTimersByTimeAsync(600);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(2);
    expect(get().status.value).toBe("saved");
    expect(get().savedAt.value).toBeInstanceOf(Date);
    expect(useSaveStatus().status.value).toBe("saved");
  });

  it("passes status saving while in flight and saves changes made meanwhile afterwards", async () => {
    let release: () => void = () => {};
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((r) => (release = r)))
      .mockResolvedValue(undefined);
    const { get } = host(() => useAutosave<string>(save));
    get().schedule("a");
    await vi.advanceTimersByTimeAsync(700);
    expect(get().status.value).toBe("saving");
    expect(useSaveStatus().status.value).toBe("saving");
    get().schedule("b");
    await vi.advanceTimersByTimeAsync(700);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(save.mock.calls.map((c) => c[0])).toEqual(["a", "b"]);
    expect(get().status.value).toBe("saved");
  });

  it("flush saves immediately; without pending work it does nothing", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { get } = host(() => useAutosave<number>(save));
    await get().flush();
    expect(save).not.toHaveBeenCalled();
    get().schedule(5);
    await get().flush();
    expect(save).toHaveBeenCalledWith(5);
  });

  it("cancel drops pending changes", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { get } = host(() => useAutosave<number>(save));
    get().schedule(1);
    get().cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps a failed value and retries it on flush", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValue(undefined);
    const { get } = host(() => useAutosave<number>(save));
    get().schedule(7);
    await vi.advanceTimersByTimeAsync(700);
    expect(get().status.value).toBe("error");
    await get().flush();
    expect(save).toHaveBeenLastCalledWith(7);
    expect(get().status.value).toBe("saved");
  });

  it("reports an error and retries with the next change", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValue(undefined);
    const { get } = host(() => useAutosave<number>(save));
    get().schedule(1);
    await vi.advanceTimersByTimeAsync(700);
    expect(get().status.value).toBe("error");
    expect(get().conflict.value).toBe(false);
    get().schedule(2);
    await vi.advanceTimersByTimeAsync(700);
    expect(get().status.value).toBe("saved");
    expect(get().error.value).toBeNull();
  });

  it.each([409, 412])(
    "treats %i as conflict, blocks further saves and reload resets",
    async (code) => {
      const save = vi.fn().mockRejectedValue({ response: { status: code } });
      const onReload = vi.fn();
      const { get } = host(() => useAutosave<number>(save, { onReload }));
      get().schedule(1);
      await vi.advanceTimersByTimeAsync(700);
      expect(get().conflict.value).toBe(true);
      expect(useSaveStatus().conflict.value).toBe(true);
      expect(useSaveStatus().status.value).toBe("error");
      get().schedule(2);
      await vi.advanceTimersByTimeAsync(700);
      expect(save).toHaveBeenCalledTimes(1);
      useSaveStatus().reload();
      expect(onReload).toHaveBeenCalledTimes(1);
      expect(get().conflict.value).toBe(false);
      expect(get().status.value).toBe("idle");
    },
  );

  it("flushes on unmount and unregisters its status source", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { w, get } = host(() => useAutosave<number>(save));
    get().schedule(9);
    w.unmount();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledWith(9);
    expect(useSaveStatus().status.value).toBe("idle");
  });

  it("works outside a component", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const a = useAutosave<number>(save, { delay: 10 });
    a.schedule(1);
    await vi.advanceTimersByTimeAsync(10);
    expect(save).toHaveBeenCalled();
  });

  it("classifies conflict errors", () => {
    expect(isConflictError({ response: { status: 409 } })).toBe(true);
    expect(isConflictError({ response: { status: 412 } })).toBe(true);
    expect(isConflictError({ response: { status: 400 } })).toBe(false);
    expect(isConflictError(new Error("x"))).toBe(false);
  });
});

describe("useSaveStatus", () => {
  beforeEach(() => resetSaveStatus());
  it("aggregates several sources and takes the latest time", async () => {
    const a = useAutosave<number>(vi.fn().mockResolvedValue(undefined), { delay: 0 });
    const b = useAutosave<number>(vi.fn().mockRejectedValue(new Error("x")), { delay: 0 });
    a.schedule(1);
    await a.flush();
    expect(useSaveStatus().status.value).toBe("saved");
    expect(useSaveStatus().savedAt.value).toBeInstanceOf(Date);
    b.schedule(1);
    await b.flush();
    expect(useSaveStatus().status.value).toBe("error");
    expect(useSaveStatus().conflict.value).toBe(false);
    useSaveStatus().reload();
    expect(useSaveStatus().savedAt.value).toBeInstanceOf(Date);
  });
});

describe("useUndoToast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useUndoToast().dismiss();
  });
  afterEach(() => vi.useRealTimers());

  it("show offers undo, hides after 6 s", () => {
    const t = useUndoToast();
    t.show("Gelöscht", vi.fn());
    expect(t.visible.value).toBe(true);
    expect(t.canUndo.value).toBe(true);
    expect(t.label.value).toBe("Gelöscht");
    vi.advanceTimersByTime(5900);
    expect(t.visible.value).toBe(true);
    vi.advanceTimersByTime(200);
    expect(t.visible.value).toBe(false);
  });
  it("notify has no undo and hides after 3 s; a new toast replaces the old timer", () => {
    const t = useUndoToast();
    t.show("a", vi.fn());
    vi.advanceTimersByTime(5000);
    t.notify("b");
    expect(t.canUndo.value).toBe(false);
    vi.advanceTimersByTime(3100);
    expect(t.visible.value).toBe(false);
  });
  it("undo runs the function once and hides; false when it throws", async () => {
    const t = useUndoToast();
    const fn = vi.fn().mockResolvedValue(undefined);
    t.show("x", fn);
    expect(await t.undo()).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(t.visible.value).toBe(false);
    expect(await t.undo()).toBe(true);
    t.show("y", () => Promise.reject(new Error("no")));
    expect(await t.undo()).toBe(false);
  });
  it("UndoToast component renders, undoes and reports a failed undo", async () => {
    const w = mount(UndoToast, { global: { plugins: [adminI18n()] } });
    expect(w.find(".toast").exists()).toBe(false);
    const t = useUndoToast();
    const fn = vi.fn();
    t.show("Technologie gelöscht", fn);
    await nextTick();
    expect(w.text()).toContain("Technologie gelöscht");
    await w.find("button").trigger("click");
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalled();
    t.show("z", () => {
      throw new Error("no");
    });
    await nextTick();
    await w.find("button").trigger("click");
    await vi.advanceTimersByTimeAsync(0);
    expect(w.text()).toContain("Rückgängig nicht möglich");
    expect(w.find("button").exists()).toBe(false);
  });
});

describe("palette and theme", () => {
  const palette: AdminPalette = {
    accent: "#111111",
    work: "#222222",
    school: "#333333",
    life: "#444444",
    bg: "#555555",
    surface: "#666666",
    ink: "#777777",
    muted: "#888888",
  };
  it("sets all variables in light, only accent and lanes in dark, clears on null", () => {
    const el = document.createElement("div");
    applyAdminPalette(el, palette, false);
    expect(el.style.getPropertyValue("--accent")).toBe("#111111");
    expect(el.style.getPropertyValue("--bg")).toBe("#555555");
    applyAdminPalette(el, palette, true);
    expect(el.style.getPropertyValue("--life")).toBe("#444444");
    expect(el.style.getPropertyValue("--bg")).toBe("");
    applyAdminPalette(el, null, false);
    expect(el.style.getPropertyValue("--accent")).toBe("");
  });
  it("keeps the shared palette state", () => {
    const p = useAdminPalette();
    p.setPalette(palette);
    expect(useAdminPalette().palette.value?.accent).toBe("#111111");
    p.setPalette(null);
    expect(p.palette.value).toBeNull();
  });
  it("persists the theme and follows prefers-color-scheme by default", () => {
    localStorage.clear();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    resetAdminTheme();
    const th = useAdminTheme();
    expect(th.theme.value).toBe("dark");
    th.toggle();
    expect(th.theme.value).toBe("light");
    expect(localStorage.getItem("mycv:admin-theme")).toBe("light");
    resetAdminTheme();
    expect(th.isDark.value).toBe(false);
    localStorage.clear();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    resetAdminTheme();
    expect(th.theme.value).toBe("light");
    th.setTheme("dark");
    expect(th.isDark.value).toBe(true);
    vi.unstubAllGlobals();
    localStorage.clear();
  });
});
