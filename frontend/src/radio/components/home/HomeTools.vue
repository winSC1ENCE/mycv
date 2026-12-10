<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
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

// Phones (below 520 px): the four tools sit in a tray behind one menu button.
// Wider screens show the tray inline and hide the button (CSS only).
const open = ref(false);
const root = ref<HTMLElement | null>(null);
function onDocPointer(e: PointerEvent): void {
  if (open.value && !root.value?.contains(e.target as Node)) open.value = false;
}
function onDocKey(e: KeyboardEvent): void {
  if (open.value && e.key === "Escape") open.value = false;
}
onMounted(() => {
  document.addEventListener("pointerdown", onDocPointer);
  document.addEventListener("keydown", onDocKey);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocPointer);
  document.removeEventListener("keydown", onDocKey);
});
function openKey(): void {
  open.value = false;
  emit("key");
}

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
  <div ref="root" class="tools" :class="{ open }">
    <button
      type="button"
      class="hb mnu"
      :aria-expanded="open"
      aria-controls="radio-tools-tray"
      :aria-label="open ? t('radiohome.tools.menuClose') : t('radiohome.tools.menu')"
      :data-testid="TID.toolsMenu"
      @click="open = !open"
    >
      <RadioIcon :name="open ? 'x' : 'more'" />
    </button>
    <div id="radio-tools-tray" class="tray">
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
        @click="openKey"
      >
        <RadioIcon name="key" />
      </button>
    </div>
  </div>
</template>
