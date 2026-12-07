import { defineStore } from "pinia";
import { ref } from "vue";
import type { NoiseEngine } from "../audio/engine";

/** Factory of the noise engine; replaceable in tests. */
export type EngineLoader = () => Promise<NoiseEngine>;

async function loadEngine(): Promise<NoiseEngine> {
  const [{ createNoiseEngine }, { createBrowserContext }] = await Promise.all([
    import("../audio/engine"),
    import("../audio/context"),
  ]);
  return createNoiseEngine({ createContext: createBrowserContext });
}

/**
 * Sound switch and noise engine. The engine chunk is loaded by dynamic import;
 * the AudioContext is created only after the first pointerdown or keydown
 * (autoplay policy). Every gesture and every switch-on resumes a suspended
 * context (Safari, context created outside a gesture), as in the POC. Sound defaults to on and is not persisted.
 */
export const useRadioSoundStore = defineStore("radioSound", () => {
  const on = ref(true);
  const gesture = ref(false);
  let engine: NoiseEngine | null = null;
  let loading: Promise<void> | null = null;
  let loader: EngineLoader = loadEngine;
  let disarm: (() => void) | null = null;

  function ensureContext(): void {
    if (engine !== null && gesture.value && on.value) engine.init();
  }

  function load(): Promise<void> {
    loading ??= loader().then((e) => {
      engine = e;
      e.setOn(on.value);
      ensureContext();
    });
    return loading;
  }

  /** Test hook: replaces the engine factory and resets the loaded engine. */
  function setLoader(next: EngineLoader): void {
    loader = next;
    engine = null;
    loading = null;
  }

  /** Starts loading the engine and waits for the first user gesture. Returns a disposer. */
  function arm(target: Window = window): () => void {
    disarm?.();
    void load();
    const onGesture = (): void => {
      gesture.value = true;
      ensureContext();
      engine?.resume();
    };
    const stopListening = (): void => {
      target.removeEventListener("pointerdown", onGesture, true);
      target.removeEventListener("keydown", onGesture, true);
      if (disarm === stopListening) disarm = null;
    };
    target.addEventListener("pointerdown", onGesture, true);
    target.addEventListener("keydown", onGesture, true);
    disarm = stopListening;
    return stopListening;
  }

  /** Turns sound on or off (master gain; the noise keeps its schedule). */
  function setOn(next: boolean): void {
    on.value = next;
    engine?.setOn(next);
    ensureContext();
  }

  function toggle(): void {
    setOn(!on.value);
  }

  function level(v: number, bright?: number, whistle?: number, whistleFrequency?: number): void {
    engine?.level(v, bright, whistle, whistleFrequency);
  }

  function burst(ms?: number, v?: number): void {
    engine?.burst(ms, v);
  }

  function stop(): void {
    engine?.stop();
  }

  return { on, gesture, arm, setOn, toggle, level, burst, stop, setLoader };
});
