import { inject, onBeforeUnmount, provide, ref, type InjectionKey, type Ref } from "vue";

/** One audio element per admin page, created on the first click (no autoplay). */
export interface AdminAudioPlayer {
  /** URL currently playing, or null. */
  playing: Ref<string | null>;
  /** Play `url`; a second click on the same URL stops it. */
  toggle: (url: string) => void;
  stop: () => void;
}

export const AUDIO_PLAYER_KEY: InjectionKey<AdminAudioPlayer> = Symbol("admin-audio-player");

/** Create the player of a page; `createAudio` is the test seam. */
export function createAdminAudioPlayer(
  createAudio: () => HTMLAudioElement = () => new Audio(),
): AdminAudioPlayer {
  const playing = ref<string | null>(null);
  let element: HTMLAudioElement | null = null;

  function stop(): void {
    if (element) {
      element.pause();
      element.removeAttribute("src");
    }
    playing.value = null;
  }

  function toggle(url: string): void {
    if (playing.value === url) {
      stop();
      return;
    }
    if (!element) {
      element = createAudio();
      element.preload = "none";
      element.addEventListener("ended", () => {
        playing.value = null;
      });
      element.addEventListener("error", () => {
        playing.value = null;
      });
    }
    element.src = url;
    playing.value = url;
    void element.play().catch(() => {
      playing.value = null;
    });
  }

  return { playing, toggle, stop };
}

/** Provide a page player (stopped on unmount) and return it. */
export function provideAdminAudioPlayer(): AdminAudioPlayer {
  const player = createAdminAudioPlayer();
  provide(AUDIO_PLAYER_KEY, player);
  onBeforeUnmount(player.stop);
  return player;
}

/** The page player; a private one when no page provided it. */
export function useAdminAudioPlayer(): AdminAudioPlayer {
  return inject(AUDIO_PLAYER_KEY, null) ?? createAdminAudioPlayer();
}
