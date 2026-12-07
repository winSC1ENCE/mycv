<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { ContactLink } from "./stationViews";

defineProps<{ links: ContactLink[] }>();
const { t } = useI18n();
</script>

<template>
  <div class="cx" data-station="contact">
    <h2>{{ t("radiodomain.stations.contact") }}</h2>
    <p class="lead">{{ t("radioplayer.view.contact.lead") }}</p>
    <a
      v-for="link in links"
      :key="link.href"
      class="ghost"
      :href="link.href"
      :target="link.href.startsWith('mailto:') ? undefined : '_blank'"
      rel="noopener noreferrer"
    >
      {{ link.label }}
    </a>
    <button v-if="links.length === 0" class="ghost" type="button" disabled>
      {{ t("radioplayer.view.contact.none") }}
    </button>
  </div>
</template>
