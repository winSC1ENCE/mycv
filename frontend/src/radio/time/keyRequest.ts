import type { InjectionKey } from "vue";

/**
 * Asks the host (RadioView) to open the access-key dialog, the same one the key
 * button on the home page opens. A locked document tile calls it on click or Enter;
 * the dialog itself is not duplicated.
 */
export const KEY_REQUEST_KEY: InjectionKey<() => void> = Symbol("radio-key-request");
