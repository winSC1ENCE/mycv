import type { SpeechPort } from "../player/ports";

/** No-op speech: `say` resolves at once so that `audioDone` is constantly true. */
export function createNoopSpeech(): SpeechPort {
  return {
    say: () => Promise.resolve(),
    stop: () => undefined,
    pause: () => undefined,
    resume: () => undefined,
  };
}
