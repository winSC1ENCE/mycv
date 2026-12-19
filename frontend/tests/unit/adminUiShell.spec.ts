import { beforeEach, describe, expect, it, vi } from "vitest";
import { h } from "vue";
import { RouterView } from "vue-router";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory, createRouter } from "vue-router";
import { adminI18n } from "./helpers-adminui";

vi.stubGlobal("scrollTo", vi.fn());
const fetchMe = vi.fn();
const logout = vi.fn();
vi.mock("@/api/auth", () => ({
  fetchMe: () => fetchMe(),
  login: vi.fn(),
  logout: () => logout(),
}));

const designLoad = vi.hoisted(() => vi.fn());
vi.mock("@/api/admin/design", () => ({ designApi: { load: designLoad } }));

import AdminLayout from "@/views/admin/AdminLayout.vue";
import SortableList from "@/components/admin/SortableList.vue";
import { useAdminPalette } from "@/composables/useAdminPalette";
import { resetAdminTheme, useAdminTheme } from "@/composables/useAdminTheme";
import { useAuthStore } from "@/stores/auth";

const names = [
  "admin-overview",
  "admin-chapters",
  "admin-chapter",
  "admin-stack",
  "admin-person",
  "admin-design",
  "admin-applications",
  "admin-application",
  "admin-media",
  "admin-legal",
  "admin-audio",
  "admin-access",
];

describe("router: new admin routes and redirects", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchMe.mockResolvedValue({ id: 1, username: "a", is_staff: true });
  });

  it("resolves every new route name to its path", async () => {
    const { default: router } = await import("@/router");
    const paths = names.map((n) => router.resolve({ name: n, params: { id: 7 } }).path);
    expect(paths).toEqual([
      "/admin",
      "/admin/kapitel",
      "/admin/kapitel/7",
      "/admin/stack",
      "/admin/person",
      "/admin/design",
      "/admin/bewerbungen",
      "/admin/bewerbungen/7",
      "/admin/medien",
      "/admin/rechtliches",
      "/admin/audio",
      "/admin/zugangslinks",
    ]);
  });

  it.each([
    ["/admin/dashboard", "/admin"],
    ["/admin/skills", "/admin/stack"],
    ["/admin/technologies", "/admin/stack"],
    ["/admin/certificates", "/admin/kapitel"],
    ["/admin/social-links", "/admin/person"],
    ["/admin/access-keys", "/admin/zugangslinks"],
    ["/admin/readmes", "/admin/bewerbungen"],
    ["/admin/letters", "/admin/bewerbungen"],
    ["/admin/chapters", "/admin/kapitel"],
    ["/admin/chapters/5", "/admin/kapitel/5"],
  ])("redirects %s to %s", async (from, to) => {
    const { default: router } = await import("@/router");
    await router.push(from);
    expect(router.currentRoute.value.fullPath).toBe(to);
    expect(router.currentRoute.value.meta.layout).toBe("admin");
  });
});

describe("AdminLayout", () => {
  async function mountLayout() {
    setActivePinia(createPinia());
    fetchMe.mockResolvedValue({ id: 1, username: "nico", is_staff: true });
    const auth = useAuthStore();
    await auth.init();
    const page = { render: () => h("p", { id: "page" }, "Seite") };
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: "/admin",
          component: AdminLayout,
          children: [
            { path: "", name: "admin-overview", component: page },
            ...names.slice(1).map((n, i) => ({ path: `p${i}/:id?`, name: n, component: page })),
          ],
        },
        { path: "/", name: "home", component: page },
      ],
    });
    await router.push({ name: "admin-stack", params: { id: "1" } });
    const w = mount(
      { render: () => h(RouterView) },
      { global: { plugins: [adminI18n(), router] }, attachTo: document.body },
    );
    await flushPromises();
    return { w, router };
  }

  beforeEach(() => {
    localStorage.clear();
    resetAdminTheme();
    useAdminPalette().setPalette(null);
    designLoad.mockReset();
    designLoad.mockResolvedValue({});
    logout.mockReset();
    logout.mockResolvedValue(undefined);
  });

  it("renders the ten nav entries, highlights the active one and shows the page", async () => {
    const { w } = await mountLayout();
    const links = w.findAll(".nav a");
    expect(links.map((l) => l.text())).toEqual([
      "Übersicht",
      "Kapitel",
      "Stack",
      "Person",
      "Design",
      "Bewerbungen",
      "Medien",
      "Rechtliches",
      "Audio",
      "Zugangslinks",
    ]);
    expect(links[2].attributes("aria-current")).toBe("page");
    expect(w.find(".top .title").text()).toBe("Stack");
    expect(w.find("#page").exists()).toBe(true);
    expect(w.text()).toContain("nico");
    w.unmount();
  });

  it("highlights the list entry on a detail route", async () => {
    const { w, router } = await mountLayout();
    await router.push({ name: "admin-chapter", params: { id: "3" } });
    await flushPromises();
    expect(w.findAll(".nav a")[1].attributes("aria-current")).toBe("page");
    await router.push({ name: "admin-overview" });
    await flushPromises();
    expect(w.find(".top .title").text()).toBe("Übersicht");
    w.unmount();
  });

  it("toggles the theme attribute and persists it", async () => {
    const { w } = await mountLayout();
    const root = w.find(".admin-root");
    const before = root.attributes("data-admin-theme");
    await w.find(".foot button").trigger("click");
    expect(root.attributes("data-admin-theme")).not.toBe(before);
    expect(localStorage.getItem("mycv:admin-theme")).toBe(root.attributes("data-admin-theme"));
    w.unmount();
  });

  it("applies the palette variables to the root", async () => {
    const { w } = await mountLayout();
    useAdminTheme().setTheme("light");
    useAdminPalette().setPalette({
      accent: "#ff00aa",
      work: "#111111",
      school: "#222222",
      life: "#333333",
      bg: "#444444",
      surface: "#555555",
      ink: "#666666",
      muted: "#777777",
    });
    await flushPromises();
    const el = w.find(".admin-root").element as HTMLElement;
    expect(el.style.getPropertyValue("--accent")).toBe("#ff00aa");
    expect(el.style.getPropertyValue("--bg")).toBe("#444444");
    w.unmount();
  });

  it("applies the stored radio palette of the person on startup", async () => {
    useAdminTheme().setTheme("light");
    designLoad.mockResolvedValue({
      palette: {
        name: "Salbei",
        accent: "#123456",
        work: "#111111",
        school: "#222222",
        life: "#333333",
        bg: "#444444",
        surface: "#555555",
        ink: "#666666",
        muted: "#777777",
      },
    });
    const { w } = await mountLayout();
    const el = w.find(".admin-root").element as HTMLElement;
    expect(useAdminPalette().palette.value?.name).toBe("Salbei");
    expect(el.style.getPropertyValue("--accent")).toBe("#123456");
    w.unmount();
  });

  it("keeps the default palette when loading the person fails", async () => {
    designLoad.mockRejectedValue(new Error("down"));
    const { w } = await mountLayout();
    expect(useAdminPalette().palette.value).toBeNull();
    w.unmount();
  });

  it("opens and closes the mobile drawer (button, link, Esc, scrim)", async () => {
    const { w, router } = await mountLayout();
    const menu = w.find(".top button");
    expect(menu.attributes("aria-expanded")).toBe("false");
    await menu.trigger("click");
    expect(w.find(".side").classes()).toContain("open");
    expect(menu.attributes("aria-expanded")).toBe("true");
    await w.find(".scrim").trigger("click");
    expect(w.find(".side").classes()).not.toContain("open");
    await menu.trigger("click");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(w.find(".side").classes()).not.toContain("open");
    await menu.trigger("click");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    await w.findAll(".nav a")[0].trigger("click");
    await router.push({ name: "admin-media" });
    await flushPromises();
    expect(w.find(".side").classes()).not.toContain("open");
    w.unmount();
  });

  it("logs out and returns to the start page", async () => {
    const { w, router } = await mountLayout();
    await w.find(".user button").trigger("click");
    await flushPromises();
    expect(logout).toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe("/");
    w.unmount();
  });
});

describe("SortableList keyboard support", () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
  function mk() {
    return mount(SortableList, {
      props: { items },
      slots: {
        item: `<template #item="{ item, index, onHandleKeydown }">
          <button class="drag-handle" :data-id="item.id" @keydown="onHandleKeydown">{{ index }}-{{ item.id }}</button>
        </template>`,
      },
      global: { plugins: [adminI18n()] },
      attachTo: document.body,
    });
  }

  it("moves with Alt+Arrow, emits the new order and announces the position", async () => {
    const w = mk();
    const handles = () => w.findAll(".drag-handle");
    await handles()[0].trigger("keydown", { key: "ArrowDown", altKey: true });
    await flushPromises();
    expect(w.emitted("reorder")?.[0]).toEqual([[2, 1, 3]]);
    expect(handles().map((h) => h.attributes("data-id"))).toEqual(["2", "1", "3"]);
    expect(w.find(".sr-only").text()).toBe("Position 2 von 3");
    expect(document.activeElement?.getAttribute("data-id")).toBe("1");
    await handles()[1].trigger("keydown", { key: "ArrowUp", altKey: true });
    await flushPromises();
    expect(w.emitted("reorder")?.[1]).toEqual([[1, 2, 3]]);
    w.unmount();
  });

  it("ignores plain arrows and moves past the ends", async () => {
    const w = mk();
    await w.findAll(".drag-handle")[0].trigger("keydown", { key: "ArrowDown" });
    await w.findAll(".drag-handle")[0].trigger("keydown", { key: "ArrowUp", altKey: true });
    await w.findAll(".drag-handle")[0].trigger("keydown", { key: "x", altKey: true });
    expect(w.emitted("reorder")).toBeUndefined();
    w.unmount();
  });

  it("follows prop changes", async () => {
    const w = mk();
    await w.setProps({ items: [{ id: 9 }] });
    expect(w.findAll(".drag-handle")).toHaveLength(1);
    w.unmount();
  });
});
