<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useLocaleStore } from "@/stores/locale";
import { useRadioThemeStore } from "../stores/theme";

defineProps<{ keyActive: boolean }>();
const emit = defineEmits<{ (e: "key"): void }>();

const { locale: i18nLocale } = useI18n();
const localeStore = useLocaleStore();
const { locale } = storeToRefs(localeStore);
const themeStore = useRadioThemeStore();
const { theme } = storeToRefs(themeStore);

function toggleLocale(): void {
  localeStore.toggle();
  i18nLocale.value = localeStore.locale;
}
</script>

<template>
  <div class="radio-tools">
    <button
      type="button"
      class="radio-btn radio-btn--tool"
      :aria-label="$t('radio.tools.language')"
      data-testid="radio-lang"
      @click="toggleLocale"
    >
      {{ locale === "en" ? "DE" : "EN" }}
    </button>
    <button
      type="button"
      class="radio-btn radio-btn--tool"
      :aria-label="theme === 'light' ? $t('radio.tools.toDark') : $t('radio.tools.toLight')"
      data-testid="radio-theme"
      @click="themeStore.toggle()"
    >
      {{ theme === "light" ? "☾" : "☀" }}
    </button>
    <button
      type="button"
      class="radio-btn radio-btn--tool"
      :aria-label="$t('radio.tools.key')"
      :aria-pressed="keyActive"
      data-testid="radio-key-open"
      @click="emit('key')"
    >
      {{ "🔑" }}
    </button>
  </div>
</template>
