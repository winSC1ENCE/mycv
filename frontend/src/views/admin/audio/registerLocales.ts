import { useI18n } from "vue-i18n";
import de from "./locales/de.json";
import en from "./locales/en.json";

/** Merge the audio admin texts (adminAudio.*) into the global i18n messages (idempotent). */
export function registerAudioLocales(): void {
  const { mergeLocaleMessage } = useI18n();
  mergeLocaleMessage("en", en);
  mergeLocaleMessage("de", de);
}
