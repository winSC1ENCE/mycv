import { getCurrentScope, onScopeDispose, ref, type Ref } from "vue";

const QUERY = "(prefers-reduced-motion: reduce)";

/** Live `prefers-reduced-motion: reduce`; follows changes at runtime. */
export function useReducedMotion(): Readonly<Ref<boolean>> {
  const reduced = ref(false);
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return reduced;
  const mql = window.matchMedia(QUERY);
  reduced.value = mql.matches;
  const onChange = (event: MediaQueryListEvent): void => {
    reduced.value = event.matches;
  };
  mql.addEventListener("change", onChange);
  if (getCurrentScope()) onScopeDispose(() => mql.removeEventListener("change", onChange));
  return reduced;
}
