import { createI18n } from "vue-i18n";
import de from "@/views/admin/locales/de.json";
import en from "@/views/admin/locales/en.json";

/** i18n instance with the admin shell and UI texts (default German). */
export function adminI18n(locale: "de" | "en" = "de") {
  return createI18n({ legacy: false, locale, fallbackLocale: "en", messages: { de, en } });
}
