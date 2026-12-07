import { nextTick, onBeforeUnmount, onMounted, ref, type Ref } from "vue";

/** Content is taller than the box by more than this [px] (POC `RM.overflows`). */
export const OVERFLOW_TOLERANCE = 2;

/**
 * Flag for `.pbody.scrolls`: set when the content of `body` is taller than the box.
 * `measure()` resets the scroll position, clears the flag, waits for the layout and
 * measures again (the stable scrollbar gutter keeps the content width equal in both
 * states). Also measured on window resize.
 */
export function useScrollsFlag(body: Ref<HTMLElement | null>): {
  scrolls: Ref<boolean>;
  measure: () => Promise<void>;
} {
  const scrolls = ref(false);

  async function measure(): Promise<void> {
    const el = body.value;
    if (el === null) return;
    el.scrollTop = 0;
    scrolls.value = false;
    await nextTick();
    scrolls.value = el.scrollHeight > el.clientHeight + OVERFLOW_TOLERANCE;
  }

  const onResize = (): void => {
    void measure();
  };
  onMounted(() => window.addEventListener("resize", onResize));
  onBeforeUnmount(() => window.removeEventListener("resize", onResize));

  return { scrolls, measure };
}
