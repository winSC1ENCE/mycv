<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { SkillLevel } from "./stationViews";

defineProps<{ levels: SkillLevel[] }>();
const { t } = useI18n();
</script>

<template>
  <div class="cx" data-station="stack">
    <h2>{{ t("radiodomain.stations.stack") }}</h2>
    <div v-for="group in levels" :key="group.level" :class="['lvl', `l${group.level}`]">
      <div class="lvl-h">{{ t(`radioplayer.view.level.${group.level}`) }}</div>
      <div class="sk">
        <div v-for="skill in group.skills" :key="skill.name" class="sk-r">
          <b>{{ skill.name }}</b>
          <span class="sk-l" role="img" :aria-label="`${group.level}/5`">
            <i v-for="n in 5" :key="n" :class="{ on: n <= group.level }" />
          </span>
        </div>
      </div>
    </div>
    <p class="note">{{ t("radioplayer.view.scale") }}</p>
  </div>
</template>
