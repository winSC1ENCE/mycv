<template>
  <section class="card">
    <h2 v-if="title">{{ title }}</h2>
    <slot />
  </section>
</template>

<script setup lang="ts">
defineProps<{ title?: string }>();
</script>

<style scoped>
.card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 18px;
}
h2 {
  margin: 0 0 12px;
  font-size: 1.05rem;
}
</style>
