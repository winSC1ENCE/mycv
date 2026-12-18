<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import { useHead } from "@unhead/vue";
import { useI18n } from "vue-i18n";
import { usePageMeta } from "@/composables/usePageMeta";
import { useLocaleStore } from "@/stores/locale";
import PrivacyCredits from "../privacy/PrivacyCredits.vue";
import PrivacyImprint from "../privacy/PrivacyImprint.vue";
import PrivacyHeader from "../privacy/PrivacyHeader.vue";
import RichText from "../time/RichText.vue";
import {
  blocksFromApi,
  fetchPrivacySections,
  STATIC_SECTION_KEYS,
  type PrivacyBlock,
  type PublicPrivacySection,
} from "../privacy/sections";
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

// The sections come from the admin (#176). When the API fails, the static texts of the locale
// files are shown instead. The image credits (key "credits") and the imprint stay dynamic.
const apiRows = ref<PublicPrivacySection[] | null>(null);
const ready = ref(false);

onMounted(async () => {
  try {
    apiRows.value = await fetchPrivacySections();
  } catch {
    apiRows.value = null;
  }
  ready.value = true;
});

const blocks = computed<PrivacyBlock[]>(() => {
  if (apiRows.value) return blocksFromApi(apiRows.value, locale.value);
  return STATIC_SECTION_KEYS.map((id) => ({
    key: id,
    title: t(`radioprivacy.sections.${id}.title`),
    paragraphs: [t(`radioprivacy.sections.${id}.body`)],
  }));
});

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
          <template v-if="ready">
            <section
              v-for="block in blocks"
              :key="block.key"
              class="pv-sec"
              :aria-labelledby="`pv-${block.key}`"
              :data-testid="`radio-privacy-sec-${block.key}`"
            >
              <h2 :id="`pv-${block.key}`">{{ block.title }}</h2>
              <p v-for="(para, i) in block.paragraphs" :key="i" class="pv-para">
                <RichText :text="para" />
              </p>
              <PrivacyCredits v-if="block.key === 'credits'" :locale="locale" />
            </section>
            <section class="pv-sec" aria-labelledby="pv-imprint">
              <h2 id="pv-imprint">{{ t("radioprivacy.sections.imprint.title") }}</h2>
              <PrivacyImprint :locale="locale" />
            </section>
          </template>
        </main>
      </div>
    </div>
  </div>
</template>
