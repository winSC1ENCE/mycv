<template>
  <div ref="rootEl" class="admin-root" :data-admin-theme="theme">
    <a class="skip" href="#admin-main">{{ t("adminShell.skipToContent") }}</a>
    <div class="shell">
      <aside
        id="admin-side"
        class="side"
        :class="{ open: menuOpen }"
        :aria-label="t('adminShell.navLabel')"
      >
        <div class="brand">
          <span class="led" aria-hidden="true"></span>
          <div>
            {{ t("adminShell.brand") }}<small>{{ t("adminShell.admin") }}</small>
          </div>
        </div>
        <nav class="nav">
          <RouterLink
            v-for="item in navItems"
            :key="item.name"
            :to="{ name: item.name }"
            :aria-current="activeName === item.name ? 'page' : undefined"
            @click="menuOpen = false"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path :d="item.icon" />
            </svg>
            {{ t(`adminShell.nav.${item.key}`) }}
          </RouterLink>
        </nav>
        <div class="foot">
          <button
            type="button"
            class="btn"
            :aria-pressed="isDark"
            :aria-label="t('adminShell.darkMode')"
            :title="t('adminShell.darkMode')"
            @click="toggleTheme"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
            </svg>
          </button>
          <RouterLink class="btn ghost" to="/">{{ t("adminShell.radioLink") }}</RouterLink>
        </div>
        <div class="user">
          <span>{{ auth.user?.username }}</span>
          <button type="button" class="btn ghost" @click="handleLogout">
            {{ t("adminShell.logout") }}
          </button>
        </div>
      </aside>
      <div v-if="menuOpen" class="scrim" @click="menuOpen = false"></div>

      <div class="content">
        <header class="top">
          <button
            type="button"
            class="btn"
            :aria-label="menuOpen ? t('adminShell.closeMenu') : t('adminShell.openMenu')"
            :aria-expanded="menuOpen"
            aria-controls="admin-side"
            @click="menuOpen = !menuOpen"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <span class="title">{{ activeLabel }}</span>
          <SaveStatusPill :status="status" :time="savedAt" :conflict="conflict" @reload="reload" />
        </header>
        <div class="save-slot">
          <SaveStatusPill :status="status" :time="savedAt" :conflict="conflict" @reload="reload" />
        </div>
        <main id="admin-main" tabindex="-1">
          <RouterView />
        </main>
      </div>
    </div>
    <UndoToast />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "@/stores/auth";
import SaveStatusPill from "@/components/admin/ui/SaveStatusPill.vue";
import UndoToast from "@/components/admin/ui/UndoToast.vue";
import { designApi } from "@/api/admin/design";
import { useAdminTheme } from "@/composables/useAdminTheme";
import { applyAdminPalette, useAdminPalette } from "@/composables/useAdminPalette";
import { useSaveStatus } from "@/composables/useSaveStatus";
import { registerAdminShellLocales } from "@/views/admin/registerLocales";
import { registerChapterLocales } from "@/views/admin/chapters/registerLocales";
import "@/views/admin/admin-tokens.css";
import "@/views/admin/admin-base.css";

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const { t } = useI18n();
registerAdminShellLocales();
registerChapterLocales();

const { theme, isDark, toggle: toggleTheme } = useAdminTheme();
const { palette, setPalette } = useAdminPalette();
const { status, savedAt, conflict, reload } = useSaveStatus();

const rootEl = ref<HTMLElement | null>(null);
const menuOpen = ref(false);

interface NavItem {
  name: string;
  key: string;
  /** Route names that highlight this entry (detail pages). */
  also?: string[];
  icon: string;
}

const navItems: NavItem[] = [
  { name: "admin-overview", key: "overview", icon: "M3 11l9-8 9 8M5 10v10h14V10" },
  {
    name: "admin-chapters",
    key: "chapters",
    also: ["admin-chapter"],
    icon: "M4 6h16M4 12h16M4 18h10",
  },
  { name: "admin-stack", key: "stack", icon: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" },
  {
    name: "admin-person",
    key: "person",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  },
  {
    name: "admin-design",
    key: "design",
    icon: "M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3 9 9 0 0 0-8-11z",
  },
  {
    name: "admin-applications",
    key: "applications",
    also: ["admin-application"],
    icon: "M6 3h9l4 4v14H6zM14 3v5h5",
  },
  { name: "admin-media", key: "media", icon: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4" },
  { name: "admin-legal", key: "legal", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" },
  {
    name: "admin-audio",
    key: "audio",
    icon: "M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4",
  },
  {
    name: "admin-access",
    key: "access",
    icon: "M10 14a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 6l-1.5 1.5M14 10a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-6l1.5-1.5",
  },
];

const activeName = computed(() => {
  const name = String(route.name ?? "");
  return navItems.find((i) => i.name === name || i.also?.includes(name))?.name ?? null;
});
const activeLabel = computed(() => {
  const item = navItems.find((i) => i.name === activeName.value);
  return item ? t(`adminShell.nav.${item.key}`) : t("adminShell.admin");
});

function syncPalette(): void {
  if (rootEl.value) applyAdminPalette(rootEl.value, palette.value, isDark.value);
}
watch([palette, isDark], syncPalette, { deep: true });
onMounted(syncPalette);

/** Apply the palette of the person on every admin page (the Design page may set it first). */
async function loadPalette(): Promise<void> {
  try {
    const person = await designApi.load();
    if (!palette.value && person.palette) setPalette(person.palette);
  } catch {
    // The default palette stays; the pages report their own load errors.
  }
}
onMounted(loadPalette);

watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false;
  },
);

function onKeydown(e: KeyboardEvent): void {
  if (e.key === "Escape" && menuOpen.value) menuOpen.value = false;
}
onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));

async function handleLogout(): Promise<void> {
  await auth.logout();
  router.push("/");
}
</script>

<style scoped>
.skip {
  position: absolute;
  left: -999px;
  top: 0;
  z-index: 60;
  padding: 10px 14px;
  background: var(--surface);
}
.skip:focus {
  left: 8px;
  top: 8px;
}
.shell {
  display: grid;
  grid-template-columns: var(--side) minmax(0, 1fr);
  min-height: 100vh;
}
.side {
  position: sticky;
  top: 0;
  height: 100vh;
  padding: 20px 14px;
  border-right: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 800;
  padding: 4px 8px 16px;
}
.led {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}
.brand small {
  display: block;
  font: 700 0.68rem/1 system-ui;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted);
}
.nav {
  display: grid;
  gap: 2px;
}
.nav a {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 14px;
  color: inherit;
  text-decoration: none;
  font-weight: 600;
}
.nav a svg {
  width: 20px;
  height: 20px;
  flex: none;
}
.nav a:hover {
  background: var(--accent-soft);
}
.nav a[aria-current="page"] {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.foot {
  margin-top: auto;
  display: flex;
  gap: 8px;
}
.user {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.85rem;
  color: var(--muted);
  padding: 0 4px;
}
.content {
  min-width: 0;
  position: relative;
}
.top {
  display: none;
  position: sticky;
  top: 0;
  z-index: 20;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--line);
}
.top .title {
  font-weight: 800;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.save-slot {
  position: absolute;
  top: 20px;
  right: clamp(14px, 3vw, 36px);
  z-index: 10;
}
main {
  padding: 24px clamp(14px, 3vw, 36px) 96px;
  max-width: 1180px;
  width: 100%;
  outline: none;
}

@media (max-width: 720px) {
  .shell {
    grid-template-columns: minmax(0, 1fr);
  }
  .side {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 40;
    width: min(86vw, 300px);
    transform: translateX(-102%);
    transition: transform 0.2s;
    box-shadow: var(--shadow);
  }
  .side.open {
    transform: none;
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 30;
    background: rgba(10, 12, 20, 0.45);
  }
  .top {
    display: flex;
  }
  .save-slot {
    display: none;
  }
  main {
    padding-top: 14px;
  }
}
@media (min-width: 721px) {
  main {
    padding-top: 64px;
  }
}
</style>
