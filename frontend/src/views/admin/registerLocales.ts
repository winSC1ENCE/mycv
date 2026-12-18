import { useI18n } from "vue-i18n";
import de from "./locales/de.json";
import en from "./locales/en.json";

/** Merge the admin shell and shared UI texts (adminShell.*, adminUi.*) into the i18n messages. */
export function registerAdminShellLocales(): void {
  const { mergeLocaleMessage } = useI18n();
  mergeLocaleMessage("en", en);
  mergeLocaleMessage("de", de);
}
