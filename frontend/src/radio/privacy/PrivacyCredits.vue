<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { fetchMediaCredits, type MediaCreditEntry } from "@/api/client";
import CreditLine from "../time/CreditLine.vue";

/** List of all public third-party image credits on the privacy page (#153). */
const props = defineProps<{ locale: string }>();
const { t } = useI18n();

const entries = ref<MediaCreditEntry[] | null>(null);
const failed = ref(false);

onMounted(async () => {
  try {
    entries.value = await fetchMediaCredits();
  } catch {
    failed.value = true;
  }
});

const titlesOf = (e: MediaCreditEntry): string =>
  e.chapters.map((c) => (props.locale === "de" && c.title_de ? c.title_de : c.title)).join(", ");
</script>

<template>
  <p v-if="failed" data-testid="radio-privacy-credits-failed">
    {{ t("radioprivacy.sections.credits.failed") }}
  </p>
  <p v-else-if="entries === null">{{ t("radioprivacy.sections.credits.loading") }}</p>
  <p v-else-if="entries.length === 0" data-testid="radio-privacy-credits-empty">
    {{ t("radioprivacy.sections.credits.empty") }}
  </p>
  <ul v-else class="pv-credits" data-testid="radio-privacy-credits">
    <li v-for="(e, i) in entries" :key="i">
      <CreditLine :credit="e.credit" :chapters="titlesOf(e)" :n="`list-${i}`" />
    </li>
  </ul>
</template>
