import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { adminI18n } from "./helpers-adminui";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import LaneDot, { kindToLane } from "@/components/admin/ui/LaneDot.vue";
import NoticeItem from "@/components/admin/ui/NoticeItem.vue";
import SaveStatusPill from "@/components/admin/ui/SaveStatusPill.vue";
import LevelBars from "@/components/admin/ui/LevelBars.vue";
import BiTextField from "@/components/admin/ui/BiTextField.vue";

const global = { plugins: [adminI18n()] };

describe("AdminPage and AdminCard", () => {
  it("renders kicker, title and the actions slot", () => {
    const w = mount(AdminPage, {
      props: { title: "Stack", kicker: "Inhalt" },
      slots: { default: "<p id='body'>x</p>", actions: "<button>Neu</button>" },
    });
    expect(w.find("h1").text()).toBe("Stack");
    expect(w.find(".kick").text()).toBe("Inhalt");
    expect(w.find("button").text()).toBe("Neu");
    expect(w.find("#body").exists()).toBe(true);
  });
  it("omits kicker and actions when absent; card shows its title", () => {
    const w = mount(AdminPage, { props: { title: "A" } });
    expect(w.find(".kick").exists()).toBe(false);
    expect(w.find(".page-h__actions").exists()).toBe(false);
    const c = mount(AdminCard, { props: { title: "Karte" }, slots: { default: "inhalt" } });
    expect(c.find("h2").text()).toBe("Karte");
    expect(mount(AdminCard).find("h2").exists()).toBe(false);
  });
});

describe("SegControl", () => {
  it("marks the active option and emits the clicked value", async () => {
    const w = mount(SegControl, {
      props: {
        modelValue: "a",
        mini: true,
        ariaLabel: "Wahl",
        options: [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ],
      },
    });
    const buttons = w.findAll("button");
    expect(buttons[0].attributes("aria-pressed")).toBe("true");
    expect(buttons[1].attributes("aria-pressed")).toBe("false");
    await buttons[1].trigger("click");
    expect(w.emitted("update:modelValue")?.[0]).toEqual(["b"]);
  });
});

describe("SwitchToggle and ChipToggle", () => {
  it("switch emits the checked state", async () => {
    const w = mount(SwitchToggle, { props: { modelValue: false, label: "Im Radio" } });
    expect(w.text()).toBe("Im Radio");
    await w.find("input").setValue(true);
    expect(w.emitted("update:modelValue")?.[0]).toEqual([true]);
  });
  it("chip toggles aria-pressed value and shows the colour swatch", async () => {
    const w = mount(ChipToggle, { props: { modelValue: true, label: "Beruf", color: "red" } });
    expect(w.attributes("aria-pressed")).toBe("true");
    expect(w.find(".sw").exists()).toBe(true);
    await w.trigger("click");
    expect(w.emitted("update:modelValue")?.[0]).toEqual([false]);
  });
});

describe("LaneDot", () => {
  it("uses the lane colour token and maps kinds", () => {
    const w = mount(LaneDot, { props: { lane: "school" } });
    expect(w.attributes("style")).toContain("--c-school");
    expect(kindToLane("education")).toBe("school");
    expect(kindToLane("hobby")).toBe("life");
    expect(kindToLane("milestone")).toBe("mile");
    expect(kindToLane("project")).toBe("proj");
    expect(kindToLane("work")).toBe("work");
    expect(kindToLane("other")).toBe("work");
  });
});

describe("NoticeItem", () => {
  it("renders plain text without a link", () => {
    const w = mount(NoticeItem, { props: { title: "EN fehlt", text: "3 Kapitel", ok: true } });
    expect(w.element.tagName).toBe("DIV");
    expect(w.classes()).toContain("ok");
    expect(w.text()).toContain("3 Kapitel");
  });
  it("renders a link with the action label", () => {
    const w = mount(NoticeItem, {
      props: { title: "Datei fehlt", to: "/admin/kapitel", actionLabel: "Hochladen" },
      global: { stubs: { RouterLink: { template: "<a class='rl'><slot /></a>" } } },
    });
    expect(w.find(".rl").exists()).toBe(true);
    expect(w.find(".go").text()).toBe("Hochladen");
  });
});

describe("SaveStatusPill", () => {
  it("shows the states", () => {
    const mk = (props: Record<string, unknown>) =>
      mount(SaveStatusPill, { props: props as never, global });
    expect(mk({ status: "idle" }).text()).toBe("Bereit");
    expect(mk({ status: "saving" }).text()).toBe("Speichert ...");
    expect(mk({ status: "saved" }).text()).toBe("Gespeichert");
    expect(mk({ status: "saved", time: new Date(2026, 0, 1, 9, 5) }).text()).toMatch(
      /^Gespeichert \d/,
    );
    expect(mk({ status: "error" }).text()).toContain("Fehler beim Speichern");
  });
  it("offers reload on error and conflict", async () => {
    const w = mount(SaveStatusPill, { props: { status: "error", conflict: true }, global });
    expect(w.text()).toContain("Inzwischen geändert");
    await w.find("button").trigger("click");
    expect(w.emitted("reload")).toHaveLength(1);
    expect(
      mount(SaveStatusPill, { props: { status: "saved" }, global })
        .find("button")
        .exists(),
    ).toBe(false);
  });
});

describe("LevelBars", () => {
  const mk = (modelValue: number, extra: Record<string, unknown> = {}) =>
    mount(LevelBars, { props: { modelValue, ...extra }, global, attachTo: document.body });

  it("renders 5 bars, marks the level and emits on click", async () => {
    const w = mk(3);
    const bars = w.findAll("button");
    expect(bars).toHaveLength(5);
    expect(bars.filter((b) => b.attributes("data-on") === "true")).toHaveLength(3);
    expect(bars[2].attributes("aria-pressed")).toBe("true");
    expect(bars[3].attributes("aria-label")).toBe("Stufe 4: Solide Praxis");
    await bars[4].trigger("click");
    expect(w.emitted("update:modelValue")?.[0]).toEqual([5]);
    await bars[2].trigger("click");
    expect(w.emitted("update:modelValue")).toHaveLength(1);
    w.unmount();
  });
  it("shows the level name on hover and focus and hides it again", async () => {
    const w = mk(2);
    const bars = w.findAll("button");
    await bars[3].trigger("mouseenter");
    expect(w.find(".level").classes()).toContain("tipping");
    expect(w.find(".lvl-tip").text()).toBe("4 Solide Praxis");
    await w.find(".level").trigger("mouseleave");
    expect(w.find(".level").classes()).not.toContain("tipping");
    await bars[0].trigger("focus");
    expect(w.find(".lvl-tip").text()).toBe("1 Kenntnisse");
    await w.find(".level").trigger("focusout", { relatedTarget: document.body });
    expect(w.find(".level").classes()).not.toContain("tipping");
    w.unmount();
  });
  it("keeps the tip when focus moves inside the group", async () => {
    const w = mk(2);
    const bars = w.findAll("button");
    await bars[0].trigger("focus");
    await w.find(".level").trigger("focusout", { relatedTarget: bars[1].element });
    expect(w.find(".level").classes()).toContain("tipping");
    w.unmount();
  });
  it("supports arrow keys with roving tabindex and clamps at the ends", async () => {
    const w = mk(3);
    const bars = w.findAll("button");
    expect(bars.map((b) => b.attributes("tabindex"))).toEqual(["-1", "-1", "0", "-1", "-1"]);
    await bars[2].trigger("focus");
    await w.find(".level").trigger("keydown", { key: "ArrowRight" });
    expect(w.emitted("update:modelValue")?.[0]).toEqual([4]);
    await w.setProps({ modelValue: 4 });
    await w.find(".level").trigger("keydown", { key: "ArrowLeft" });
    expect(w.emitted("update:modelValue")?.[1]).toEqual([3]);
    await w.find(".level").trigger("keydown", { key: "x" });
    expect(w.emitted("update:modelValue")).toHaveLength(2);
    w.unmount();
    const top = mk(5);
    await top.findAll("button")[4].trigger("focus");
    await top.find(".level").trigger("keydown", { key: "ArrowUp" });
    expect(top.emitted("update:modelValue")).toBeUndefined();
    top.unmount();
  });
  it("ignores input when disabled; level 0 makes the first bar focusable", async () => {
    const w = mk(0, { disabled: true, label: "Stufe Python" });
    expect(w.find(".level").attributes("aria-label")).toBe("Stufe Python");
    expect(w.findAll("button")[0].attributes("tabindex")).toBe("0");
    await w.find(".level").trigger("keydown", { key: "ArrowRight" });
    expect(w.emitted("update:modelValue")).toBeUndefined();
    w.unmount();
  });
});

describe("BiTextField", () => {
  const mk = (props: Record<string, unknown>) =>
    mount(BiTextField, {
      props: { label: "Titel", de: "Hallo", en: "", ...props } as never,
      global,
    });

  it("renders both languages and marks the missing one", () => {
    const w = mk({});
    expect(w.findAll(".col")).toHaveLength(2);
    expect(w.find('.col[data-lang="en"]').classes()).toContain("missing");
    expect(w.find('.col[data-lang="en"]').text()).toContain("EN fehlt");
    expect(w.find('.col[data-lang="de"]').classes()).not.toContain("missing");
  });
  it("emits per language for input and textarea", async () => {
    const w = mk({});
    await w.find('input[lang="de"]').setValue("Neu");
    await w.find('input[lang="en"]').setValue("New");
    expect(w.emitted("update:de")?.[0]).toEqual(["Neu"]);
    expect(w.emitted("update:en")?.[0]).toEqual(["New"]);
    const m = mk({ multiline: true, rows: 3, required: true });
    await m.find('textarea[lang="en"]').setValue("Text");
    expect(m.emitted("update:en")?.[0]).toEqual(["Text"]);
    expect(m.find(".req").exists()).toBe(true);
  });
  it("shows a counter and flags over-limit text", () => {
    const w = mk({ limit: 3, de: "abcd" });
    expect(w.find('.col[data-lang="de"] .hint').text()).toBe("4 / 3");
    expect(w.find('.col[data-lang="de"]').classes()).toContain("invalid");
    expect(mk({ hint: "Tipp" }).find(".hint").text()).toBe("Tipp");
  });
  it("switches the visible language via the mobile switch", async () => {
    const w = mk({});
    expect(w.find(".bilingual").attributes("data-show")).toBe("de");
    const buttons = w.findAll(".langbar button");
    expect(buttons[1].text()).toContain("*");
    await buttons[1].trigger("click");
    expect(w.find(".bilingual").attributes("data-show")).toBe("en");
  });
});
