import { ref, type Ref } from "vue";
import { useRouter } from "vue-router";
import { clearAccessKey, storeAccessKey } from "@/api/client";
import { useCvStore } from "@/stores/cv";

/** Result of redeeming a ?key= link: nothing redeemed, accepted, or rejected (expired or invalid). */
export type AccessKeyStatus = "none" | "valid" | "invalid";

/** Shared status so any component (e.g. a notice banner) can show the outcome. */
export const accessKeyStatus: Ref<AccessKeyStatus> = ref("none");

/**
 * Return the given query string without the `key` parameter.
 *
 * @param search - Query string including the leading "?" (may be empty).
 * @returns Query string without `key`, with leading "?" or an empty string.
 */
export function stripKeyFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  params.delete("key");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

/**
 * Remove the `key` parameter from the address bar without a navigation.
 *
 * Privacy: the key must not stay in the browser history, bookmarks or Referer.
 */
export function removeKeyFromAddressBar(): void {
  const { pathname, search, hash } = window.location;
  window.history.replaceState(
    window.history.state,
    "",
    `${pathname}${stripKeyFromSearch(search)}${hash}`,
  );
}

export function useAccessKey(): void {
  const router = useRouter();
  const cvStore = useCvStore();

  // Read directly from window.location - Vue Router's reactive route may not be resolved
  // yet during initial setup, but URLSearchParams is always synchronously available.
  const params = new URLSearchParams(window.location.search);
  const incoming = params.get("key");

  if (incoming && incoming.length > 0) {
    storeAccessKey(incoming);
    removeKeyFromAddressBar();
    cvStore
      .load()
      .then(() => {
        // The API answers 200 with access_granted=false for expired or unknown keys.
        if (cvStore.error !== null) return; // network error: keep the key, status unknown
        if (cvStore.cv?.access_granted === true) {
          accessKeyStatus.value = "valid";
        } else {
          clearAccessKey();
          accessKeyStatus.value = "invalid";
        }
      })
      .catch(() => undefined);
    // Keep Vue Router's own route in sync with the cleaned address bar.
    router.isReady().then(() => {
      params.delete("key");
      const query = Object.fromEntries(params.entries());
      router.replace({ query });
    });
  }
}
