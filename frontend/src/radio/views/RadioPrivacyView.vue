<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useHead } from "@unhead/vue";
import { useI18n } from "vue-i18n";
import { usePageMeta } from "@/composables/usePageMeta";
import { useLocaleStore } from "@/stores/locale";
import PrivacyCredits from "../privacy/PrivacyCredits.vue";
import PrivacyImprint from "../privacy/PrivacyImprint.vue";
import PrivacyHeader from "../privacy/PrivacyHeader.vue";
import { registerMediaMessages } from "../i18n";
import { registerPrivacyMessages } from "../privacy/i18n";
import { useRadioThemeStore } from "../stores/theme";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/privacy.css";

const i18n = useI18n();
const { t } = i18n;
registerPrivacyMessages(i18n);
// The credit lines use the radiomedia labels ("Bild", "bearbeitet"); opened directly, the
// privacy page is the first view, so the namespace must be registered here as well.
registerMediaMessages(i18n);

const { locale } = storeToRefs(useLocaleStore());
const { theme } = storeToRefs(useRadioThemeStore());

const SECTIONS = [
  "overview",
  "key",
  "logs",
  "hosting",
  "links",
  "credits",
  "contact",
  "legal",
  "imprint",
] as const;

usePageMeta({
  title: () => `${t("radioprivacy.title")} - ${t("radioprivacy.brand")}`,
  description: () => t("radioprivacy.description"),
});
useHead({
  htmlAttrs: { lang: () => locale.value },
  meta: [{ name: "theme-color", content: () => (theme.value === "dark" ? "#131717" : "#f4f6f1") }],
});
</script>

<template>
  <div class="radio-root" :data-radio-theme="theme" data-testid="radio-privacy">
    <div class="pv-scroll">
      <div class="pv-page">
        <PrivacyHeader />
        <main class="pv-main">
          <h1 class="pv-title">{{ t("radioprivacy.title") }}</h1>
          <section v-for="id in SECTIONS" :key="id" class="pv-sec" :aria-labelledby="`pv-${id}`">
            <h2 :id="`pv-${id}`">{{ t(`radioprivacy.sections.${id}.title`) }}</h2>
            <p v-if="id !== 'imprint'">{{ t(`radioprivacy.sections.${id}.body`) }}</p>
            <PrivacyCredits v-if="id === 'credits'" :locale="locale" />
            <PrivacyImprint v-if="id === 'imprint'" :locale="locale" />
          </section>
        </main>
      </div>
    </div>
  </div>
</template>
