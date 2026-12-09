<script setup lang="ts">
import { computed } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useLocaleStore, type Locale } from "@/stores/locale";
import { useRadioSoundStore } from "../../stores/sound";
import { useRadioThemeStore } from "../../stores/theme";
import { TID } from "../../testids";
import RadioIcon from "../icons/RadioIcon.vue";

defineProps<{
  /** True when an access key is active. */
  keyActive: boolean;
}>();
const emit = defineEmits<{ (e: "key"): void }>();

const { t, locale: i18nLocale } = useI18n();
const localeStore = useLocaleStore();
const { locale } = storeToRefs(localeStore);
const themeStore = useRadioThemeStore();
const { theme } = storeToRefs(themeStore);
const sound = useRadioSoundStore();
const { on: soundOn } = storeToRefs(sound);

const LANGS: readonly Locale[] = ["de", "en"];

/** The button of the other language carries the test id `radio-lang` (it switches). */
const langTestId = (code: Locale): string =>
  code === locale.value ? `${TID.lang}-${code}` : TID.lang;

function setLanguage(code: Locale): void {
  if (code === locale.value) return;
  localeStore.set(code);
  i18nLocale.value = code;
}

const themeLabel = computed(() =>
  theme.value === "dark" ? t("radiohome.tools.toLight") : t("radiohome.tools.toDark"),
);
const soundLabel = computed(() =>
  soundOn.value ? t("radiohome.tools.soundOn") : t("radiohome.tools.soundOff"),
);
</script>

<template>
  <div class="tools">
    <div class="seg" role="group" :aria-label="t('radiohome.tools.language')">
      <button
        v-for="code in LANGS"
        :key="code"
        type="button"
        class="hb"
        :lang="code"
        :aria-pressed="locale === code"
        :data-testid="langTestId(code)"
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
    <button
      type="button"
      class="hb"
      :aria-pressed="soundOn"
      :aria-label="soundLabel"
      :data-testid="TID.sound"
      @click="sound.toggle()"
    >
      <RadioIcon :name="soundOn ? 'spk' : 'spkoff'" />
    </button>
    <button
      type="button"
      class="hb"
      :aria-pressed="keyActive"
      :aria-label="t('radiohome.key.open')"
      :data-testid="TID.keyOpen"
      @click="emit('key')"
    >
      <RadioIcon name="key" />
    </button>
  </div>
</template>
