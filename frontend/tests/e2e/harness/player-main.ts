// Test harness of the player overlay: a stub home (start, presets, language,
// theme) plus the real overlay, tokens of the POC. Served by the Vite dev
// server at /tests/e2e/harness/player.html; not part of the production build.
import { createApp } from "vue";
import { createPinia } from "pinia";
import { createI18n } from "vue-i18n";
import en from "@/locales/en.json";
import de from "@/locales/de.json";
import { registerAllRadioMessages } from "@/radio/i18n";
import PlayerHarness from "./PlayerHarness.vue";
import "./tokens.css";

const i18n = createI18n({
  legacy: false,
  locale: localStorage.getItem("mycv:locale") ?? "de",
  fallbackLocale: "en",
  messages: { en, de },
});
registerAllRadioMessages(i18n.global);
createApp(PlayerHarness).use(createPinia()).use(i18n).mount("#app");
