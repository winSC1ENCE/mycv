<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { LanguageRow } from "./stationViews";

defineProps<{ rows: LanguageRow[] }>();
const { t } = useI18n();
const dots = (n: number): string => "\u25CF".repeat(n);
</script>

<template>
  <div class="cx" data-station="lang">
    <h2>{{ t("radiodomain.stations.lang") }}</h2>
    <div v-for="row in rows" :key="row.code" class="lg">
      <span class="cefr">{{ row.cefr }}</span>
      <b>{{ row.name }}</b>
      <span class="dots" role="img" :aria-label="`${row.level}/5`">
        {{ dots(row.level) }}<s>{{ dots(5 - row.level) }}</s>
      </span>
    </div>
  </div>
</template>
