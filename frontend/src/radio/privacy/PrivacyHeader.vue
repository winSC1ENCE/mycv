<script setup lang="ts">
import { computed } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useLocaleStore, type Locale } from "@/stores/locale";
import { useRadioThemeStore } from "../stores/theme";
import { TID } from "../testids";
import RadioIcon from "../components/icons/RadioIcon.vue";

const { t, locale: i18nLocale } = useI18n();
const localeStore = useLocaleStore();
const { locale } = storeToRefs(localeStore);
const themeStore = useRadioThemeStore();
const { theme } = storeToRefs(themeStore);

const LANGS: readonly Locale[] = ["de", "en"];

function setLanguage(code: Locale): void {
  if (code === locale.value) return;
  localeStore.set(code);
  i18nLocale.value = code;
}

const themeLabel = computed(() =>
  theme.value === "dark" ? t("radioprivacy.toLight") : t("radioprivacy.toDark"),
);
</script>

<template>
  <header class="pv-top">
    <router-link class="pv-brand" :to="{ name: 'home' }" data-testid="radio-privacy-back">
      <span class="pv-back"><RadioIcon name="back" /></span>
      <span class="pv-brand__text">{{ t("radioprivacy.back") }}</span>
    </router-link>
    <div class="tools">
      <div class="seg" role="group" :aria-label="t('radioprivacy.language')">
        <button
          v-for="code in LANGS"
          :key="code"
          type="button"
          class="hb"
          :lang="code"
          :aria-pressed="locale === code"
          :data-testid="code === locale ? `${TID.lang}-${code}` : TID.lang"
          @click="setLanguage(code)"
        >
          {{ code.toUpperCase() }}
        </button>
      </div>
      <button
        type="button"
        class="hb"
        :aria-label="themeLabel"
        :data-testid="TID.theme"
        @click="themeStore.toggle()"
      >
        <RadioIcon :name="theme === 'dark' ? 'sun' : 'moon'" />
      </button>
    </div>
  </header>
</template>
