/**
 * The six fixed stations of the radio (frontend constants, no API data).
 * Source: design/poc/shared/rm.js (PUB), scale 87.5 to 108.0 MHz.
 */

export type StationId = "role" | "stack" | "exp" | "edu" | "lang" | "contact";

export interface Station {
  id: StationId;
  /** Frequency [MHz]. */
  frequency: number;
  /** Hue of the station colour [deg]. */
  hue: number;
  /** 1-based preset number (P1..P6). */
  num: number;
}

/** Lower end of the dial scale [MHz]. */
export const SCALE_MIN = 87.5;
/** Upper end of the dial scale [MHz]. */
export const SCALE_MAX = 108.0;

export const STATIONS: readonly Station[] = [
  { id: "role", frequency: 90.1, hue: 215, num: 1 },
  { id: "stack", frequency: 93.7, hue: 160, num: 2 },
  { id: "exp", frequency: 97.3, hue: 30, num: 3 },
  { id: "edu", frequency: 100.9, hue: 280, num: 4 },
  { id: "lang", frequency: 103.5, hue: 340, num: 5 },
  { id: "contact", frequency: 106.3, hue: 90, num: 6 },
];

/** Dial position of a frequency [0..1], pos = (f - 87.5) / 20.5. */
export function stationPos(frequency: number): number {
  return (frequency - SCALE_MIN) / (SCALE_MAX - SCALE_MIN);
}

/** Frequency text with one decimal: German comma, English point. */
export function formatFrequency(frequency: number, lang: "de" | "en"): string {
  const text = frequency.toFixed(1);
  return lang === "de" ? text.replace(".", ",") : text;
}
