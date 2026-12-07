import type { AudioContextLike } from "./types";

/** Creates the browser AudioContext, or null when unavailable. */
export function createBrowserContext(): AudioContextLike | null {
  const w = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor === undefined ? null : new Ctor();
}
