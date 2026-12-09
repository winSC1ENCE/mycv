<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { RoleView } from "./stationViews";

const props = defineProps<{ view: RoleView }>();
const { t } = useI18n();
const yearsLabel = computed(() =>
  props.view.years === null ? "" : `${t("radioplayer.view.years")} ${props.view.years.since}`,
);
</script>

<template>
  <div class="cx cx-role" data-station="role">
    <div class="cx-a">
      <p class="kick">{{ view.kicker }}</p>
      <h1>{{ view.headline }}</h1>
      <p class="lead">{{ view.summary }}</p>
    </div>
    <div class="cx-b">
      <div class="facts">
        <div v-if="view.years" class="fact">
          <b>{{ view.years.count }}</b>
          <span>{{ yearsLabel }}</span>
        </div>
        <div class="fact">
          <b>{{ view.stationCount }}</b>
          <span>{{ t("radioplayer.view.stations") }}</span>
        </div>
        <div v-if="view.degree" class="fact">
          <b>{{ view.degree.value }}</b>
          <span>{{ view.degree.label }}</span>
        </div>
      </div>
      <div v-if="view.now" class="now">
        <div>
          <small>{{ t("radioplayer.view.now") }}</small>
          <b>{{ view.now.title }}</b>
          <span>
            {{ view.now.organisation }} &middot; {{ t("radioplayer.view.since") }}
            {{ view.now.since }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
