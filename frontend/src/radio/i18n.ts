import de from "./locales/de.json";
import en from "./locales/en.json";

/** Minimal shape of `i18n.global` (and of `useI18n()` in global scope). */
export interface MessageTarget {
  mergeLocaleMessage(locale: string, message: Record<string, unknown>): void;
}

/**
 * Register the `radiotimeline` namespace on the global i18n instance, so the
 * shared `src/locales/*.json` files stay untouched. Safe to call repeatedly.
 */
export function registerTimelineMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", en);
  target.mergeLocaleMessage("de", de);
}
