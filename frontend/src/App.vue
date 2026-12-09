<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { storeToRefs } from "pinia";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { useCvStore } from "@/stores/cv";
import { useThemeStore } from "@/stores/theme";
import { useLocaleStore } from "@/stores/locale";
import { packFor } from "@/themes/registry";
import { useAccessKey } from "@/composables/useAccessKey";
import { useFavicon } from "@/composables/useFavicon";
import ErrorBoundary from "@/components/base/ErrorBoundary.vue";
import FunBubbles from "@/components/timeline/FunBubbles.vue";
import EasterEggButton from "@/components/base/EasterEggButton.vue";
import Icon from "@/components/base/Icon.vue";

const cvStore = useCvStore();
const themeStore = useThemeStore();
const localeStore = useLocaleStore();
const { cv } = storeToRefs(cvStore);
const { theme, activeFunny, funnyAvailable } = storeToRefs(themeStore);
const { locale } = storeToRefs(localeStore);
const { t, locale: i18nLocale } = useI18n();
const route = useRoute();
// The radio brings its own header and footer.
const showChrome = computed(() => route.meta.layout !== "radio");

// Active pack's optional header-brand glyph (e.g. Comic Mode's bolt).
const pack = computed(() => packFor(theme.value));

// Fun themes belong to the classic layout only: on radio routes nothing of them shows
// (no easter egg, no bubbles, no data-theme styles, default favicon), see #124.
const effectiveTheme = computed(() => (showChrome.value ? theme.value : "normal"));
watch(
  [theme, effectiveTheme],
  () => {
    document.documentElement.dataset.theme = effectiveTheme.value;
  },
  // Runs after the theme store's own watcher (flush "pre"), which writes the stored theme
  // on every change, so the effective value wins on radio routes.
  { immediate: true, flush: "post" },
);

useFavicon(effectiveTheme);

// The funny theme the public site exposes is admin-controlled (server value).
watch(
  () => cv.value?.active_funny_theme,
  (value) => themeStore.setAvailableFunny(value),
  { immediate: true },
);

// Toggle button shows the available funny theme when in normal mode, else "Normal".
const toggleLabel = computed(() => {
  if (theme.value !== "normal") return "🌞 Normal";
  const pack = packFor(activeFunny.value);
  return pack ? `${pack.emoji} ${pack.label}` : "";
});

useAccessKey();

onMounted(() => {
  cvStore.load();
});
</script>

<template>
  <header v-if="showChrome" class="header">
    <div class="container header__row">
      <router-link :to="{ name: 'classic' }" class="header__brand">
        <Icon v-if="pack?.brandIcon" :name="pack.brandIcon" :size="18" />
        {{ cv ? cv.full_name : "mycv" }}
      </router-link>
      <div class="header__actions">
        <button
          type="button"
          class="button button--ghost"
          :aria-label="t('actions.toggle_language')"
          @click="
            localeStore.toggle();
            i18nLocale = locale;
          "
        >
          {{ locale === "en" ? "DE" : "EN" }}
        </button>
        <button
          v-if="funnyAvailable || theme !== 'normal'"
          type="button"
          class="button button--ghost"
          :aria-label="t('actions.toggle_theme')"
          @click="themeStore.toggleFunny()"
        >
          {{ toggleLabel }}
        </button>
      </div>
    </div>
  </header>

  <main>
    <ErrorBoundary>
      <router-view />
    </ErrorBoundary>
  </main>

  <footer v-if="showChrome" class="footer">
    <div class="container">
      <p>© {{ new Date().getFullYear() }} {{ cv ? cv.full_name : "" }}</p>
    </div>
  </footer>

  <FunBubbles v-if="effectiveTheme !== 'normal'" />
  <EasterEggButton v-if="effectiveTheme !== 'normal'" :theme="effectiveTheme" />
</template>
