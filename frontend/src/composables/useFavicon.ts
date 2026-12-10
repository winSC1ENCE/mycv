import { watch, type Ref } from "vue";
import { packFor, type ThemeId } from "@/themes/registry";

/** "byn" flip cards (SVG, follows light/dark); PNG fallback in index.html. */
const DEFAULT_FAVICON = "/favicon.svg";
const DEFAULT_TYPE = "image/png";

function mimeFor(href: string): string {
  return href.endsWith(".svg") ? "image/svg+xml" : DEFAULT_TYPE;
}

/**
 * Swaps the browser-tab favicon for themes that declare a `favicon` in their
 * `ThemePack` (e.g. Comic Mode's bolt badge); falls back to the default
 * `/favicon.svg` for every other theme. `theme` is the theme in effect on the current
 * route (App passes "normal" on radio routes).
 */
export function useFavicon(theme: Readonly<Ref<ThemeId>>): void {
  watch(
    theme,
    (value) => {
      if (typeof document === "undefined") return;
      const href = packFor(value)?.favicon ?? DEFAULT_FAVICON;
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.type = mimeFor(href);
      link.href = href;
    },
    { immediate: true },
  );
}
