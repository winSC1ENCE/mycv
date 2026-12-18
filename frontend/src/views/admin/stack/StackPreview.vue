<template>
  <aside class="preview" :aria-label="t('adminStack.previewLabel')">
    <div class="kick">{{ t("adminStack.preview") }}</div>
    <div class="radio-prev" data-testid="stack-preview">
      <template v-if="groups.length">
        <div class="kick">{{ t("adminStack.station") }}</div>
        <div v-for="group in groups" :key="group.level" class="grp">
          <div class="grp-h">{{ group.level }} {{ t(`adminUi.levels.${group.level}`) }}</div>
          <div v-for="name in group.names" :key="name" class="lvl">
            <span>{{ name }}</span>
            <span class="pips" role="img" :aria-label="`${group.level}/5`">
              <i v-for="n in 5" :key="n" :class="{ on: n <= group.level }"></i>
            </span>
          </div>
        </div>
      </template>
      <div v-else class="empty">{{ t("adminStack.previewEmpty") }}</div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { StackTech } from "@/api/admin/stack";
import { previewGroups } from "./stackLogic";

const props = defineProps<{ techs: StackTech[] }>();
const { t } = useI18n();
const groups = computed(() => previewGroups(props.techs));
</script>

<style scoped>
.preview {
  position: sticky;
  top: 24px;
}
.kick {
  font: 800 0.7rem/1 system-ui;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent-text);
  margin-bottom: 10px;
}
.radio-prev {
  border-radius: var(--radius);
  padding: 18px;
  color: var(--ink);
  background: linear-gradient(160deg, var(--accent-soft), transparent 60%), var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}
.grp {
  margin-bottom: 10px;
}
.grp-h {
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  margin-bottom: 4px;
}
.lvl {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 6px;
  font-weight: 700;
  font-size: 0.9rem;
}
.lvl span:first-child {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.pips {
  display: inline-flex;
  gap: 3px;
}
.pips i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
  opacity: 0.25;
}
.pips i.on {
  opacity: 1;
}
@media (max-width: 900px) {
  .preview {
    position: static;
  }
}
</style>
