/** Calls on the noise port (`FxPort`, src/radio/player/ports.ts) emitted by the machine. */
export type FxCall =
  | { name: "tune" }
  | { name: "chapterChange"; auto: boolean; quiet: boolean }
  | { name: "warpStart" }
  | { name: "warpStop" }
  | { name: "pause" }
  | { name: "leave" };
