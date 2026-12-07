import mediaDe from "./locales/media.de.json";
import mediaEn from "./locales/media.en.json";
import domainDe from "./locales/domain.de.json";
import domainEn from "./locales/domain.en.json";
import homeDe from "./locales/home.de.json";
import homeEn from "./locales/home.en.json";
import playerDe from "./locales/player.de.json";
import playerEn from "./locales/player.en.json";
import timeDe from "./locales/time.de.json";
import timeEn from "./locales/time.en.json";

/** Minimal shape of `i18n.global` (and of `useI18n()` in global scope). */
export interface MessageTarget {
  mergeLocaleMessage(locale: string, message: Record<string, unknown>): void;
}

/**
 * Register the `radiomedia` namespace (chapter media, end of the show, flip
 * clock controls). Safe to call repeatedly.
 */
export function registerMediaMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", mediaEn);
  target.mergeLocaleMessage("de", mediaDe);
}

/** Register the `radiodomain` namespace (stations, mapping, dates). Stub, filled by the core strand. */
export function registerDomainMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", domainEn);
  target.mergeLocaleMessage("de", domainDe);
}

/** Register the `radiohome` namespace (home page texts). Stub, filled by the home strand. */
export function registerHomeMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", homeEn);
  target.mergeLocaleMessage("de", homeDe);
}

/** Register the `radioplayer` namespace (player texts). Stub, filled by the player strand. */
export function registerPlayerMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", playerEn);
  target.mergeLocaleMessage("de", playerDe);
}

/** Register the `radiotime` namespace (time travel texts). Stub, filled by the time travel strand. */
export function registerTimeMessages(target: MessageTarget): void {
  target.mergeLocaleMessage("en", timeEn);
  target.mergeLocaleMessage("de", timeDe);
}

/** Register all radio namespaces at once. Safe to call repeatedly. */
export function registerAllRadioMessages(target: MessageTarget): void {
  registerMediaMessages(target);
  registerDomainMessages(target);
  registerHomeMessages(target);
  registerPlayerMessages(target);
  registerTimeMessages(target);
}
