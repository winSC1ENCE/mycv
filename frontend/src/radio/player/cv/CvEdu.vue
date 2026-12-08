<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { EduRow } from "./stationViews";

defineProps<{ rows: EduRow[] }>();
const { t } = useI18n();
</script>

<template>
  <div class="cx" data-station="edu">
    <h2>{{ t("radiodomain.stations.edu") }}</h2>
    <ul class="el">
      <li v-for="row in rows" :key="row.id">
        <b>{{ row.years }}</b>
        <span>{{ row.label }}</span>
      </li>
    </ul>
  </div>
</template>
