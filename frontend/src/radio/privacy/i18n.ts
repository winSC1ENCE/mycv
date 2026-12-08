import privacyDe from "../locales/privacy.de.json";
import privacyEn from "../locales/privacy.en.json";
import type { MessageTarget } from "../i18n";

/** Register the `radioprivacy` namespace (privacy page texts). Safe to call repeatedly. */
export function registerPrivacyMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", privacyEn);
  target.mergeLocaleMessage("de", privacyDe);
}
