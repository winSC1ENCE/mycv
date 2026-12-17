<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { fetchCv } from "@/api/client";
import RichText from "../time/RichText.vue";

/**
 * Imprint of the privacy page (#161): name, location and public e-mail of the person plus the
 * imprint text of the current language (fallback: the other language). Anonymous data only,
 * never phone, address or the private e-mail.
 */
const props = defineProps<{ locale: string }>();
const { t } = useI18n();

interface ImprintData {
  name: string;
  location: string;
  email: string;
}

const data = ref<ImprintData | null>(null);
const loaded = ref(false);
const imprints = ref<{ en: string; de: string }>({ en: "", de: "" });

onMounted(async () => {
  try {
    const cv = await fetchCv();
    data.value = {
      name: cv.full_name ?? "",
      location: cv.location ?? "",
      email: cv.public_email ?? "",
    };
    imprints.value = { en: cv.imprint ?? "", de: cv.imprint_de ?? "" };
  } catch {
    data.value = null;
  }
  loaded.value = true;
});

const text = computed(() => {
  const own = props.locale === "de" ? imprints.value.de : imprints.value.en;
  const other = props.locale === "de" ? imprints.value.en : imprints.value.de;
  return (own.trim() || other.trim()).trim();
});
const hasData = computed(
  () =>
    !!data.value && !!(data.value.name || data.value.location || data.value.email || text.value),
);
</script>

<template>
  <p v-if="!loaded">{{ t("radioprivacy.sections.imprint.loading") }}</p>
  <div v-else-if="hasData && data" class="pv-imprint" data-testid="radio-privacy-imprint">
    <p v-if="data.name" class="pv-imprint__name">{{ data.name }}</p>
    <p v-if="data.location">{{ data.location }}</p>
    <p v-if="data.email">
      <a :href="`mailto:${data.email}`" data-testid="radio-privacy-imprint-mail">{{
        data.email
      }}</a>
    </p>
    <p v-if="text" class="pv-imprint__text" data-testid="radio-privacy-imprint-text">
      <RichText :text="text" />
    </p>
  </div>
  <p v-else data-testid="radio-privacy-imprint-empty">
    {{ t("radioprivacy.sections.imprint.empty") }}
  </p>
</template>
