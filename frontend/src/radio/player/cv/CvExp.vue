<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { ExpRow } from "./stationViews";

defineProps<{ rows: ExpRow[] }>();
const { t } = useI18n();
</script>

<template>
  <div class="cx" data-station="exp">
    <h2>{{ t("radiodomain.stations.exp") }}</h2>
    <ol class="xl">
      <li v-for="row in rows" :key="row.id" :class="['xrow', { now: row.ongoing }]">
        <div class="xr-y">
          <b>{{ row.from }}</b>
          <small>{{ row.to }}</small>
        </div>
        <div class="xr-b">
          <b>{{ row.title }}</b>
          <span>{{ row.organisation }} &middot; {{ row.durationText }}</span>
          <i><u :style="{ width: `${Math.round(row.share * 100)}%` }" /></i>
        </div>
      </li>
    </ol>
  </div>
</template>
