import { computed, ref } from "vue";

export type AdminTheme = "light" | "dark";

const STORAGE_KEY = "mycv:admin-theme";

function initialTheme(): AdminTheme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    /* storage unavailable: fall through to the system preference */
  }
  const dark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  return dark ? "dark" : "light";
}

const theme = ref<AdminTheme>(initialTheme());

/**
 * Admin-own light/dark theme (attribute data-admin-theme on .admin-root, not the radio theme).
 * Shared state; persisted in localStorage, default follows prefers-color-scheme.
 */
export function useAdminTheme() {
  function setTheme(next: AdminTheme): void {
    theme.value = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore: the theme just is not persisted */
    }
  }
  function toggle(): void {
    setTheme(theme.value === "dark" ? "light" : "dark");
  }
  return { theme, isDark: computed(() => theme.value === "dark"), setTheme, toggle };
}

/** Re-read the stored/system theme (tests, storage events). */
export function resetAdminTheme(): void {
  theme.value = initialTheme();
}
