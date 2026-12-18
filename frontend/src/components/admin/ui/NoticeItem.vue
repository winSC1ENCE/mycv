<template>
  <component :is="to ? RouterLink : 'div'" v-bind="to ? { to } : {}" class="notice" :class="{ ok }">
    <b>{{ title }}</b>
    <span v-if="text">{{ text }}</span>
    <span v-if="to && actionLabel" class="go">{{ actionLabel }}</span>
  </component>
</template>

<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";

defineProps<{
  title: string;
  text?: string;
  /** Link target; without it the item is plain text. */
  to?: RouteLocationRaw;
  actionLabel?: string;
  /** Positive variant (nothing to do). */
  ok?: boolean;
}>();
</script>

<style scoped>
.notice {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: "b go" "t t";
  gap: 2px 12px;
  align-items: baseline;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--warn-soft);
  color: var(--ink);
  text-decoration: none;
  margin-bottom: 8px;
  min-height: 44px;
}
.notice b {
  grid-area: b;
  line-height: 1.3;
  color: var(--warn);
}
.notice > span:not(.go) {
  grid-area: t;
  overflow-wrap: anywhere;
}
.go {
  grid-area: go;
  font-weight: 700;
  color: var(--accent-text);
  white-space: nowrap;
  justify-self: end;
}
.notice.ok {
  background: var(--accent-soft);
}
.notice.ok b {
  color: var(--accent-text);
}
</style>
