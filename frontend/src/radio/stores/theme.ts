import { defineStore } from "pinia";
import { ref, watch } from "vue";

export type RadioTheme = "light" | "dark";
/** Separate key and attribute (`data-radio-theme`); never touches the site-wide `data-theme`. */
export const RADIO_THEME_KEY = "mycv:radio-theme";

function readInitial(): RadioTheme {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(RADIO_THEME_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export const useRadioThemeStore = defineStore("radioTheme", () => {
  const theme = ref<RadioTheme>(readInitial());

  function toggle(): void {
    theme.value = theme.value === "light" ? "dark" : "light";
  }

  watch(theme, (value) => {
    if (typeof window !== "undefined") window.localStorage.setItem(RADIO_THEME_KEY, value);
  });

  return { theme, toggle };
});
