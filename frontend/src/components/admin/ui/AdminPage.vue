<template>
  <section class="admin-page">
    <header class="page-h">
      <div class="page-h__titles">
        <div v-if="kicker" class="kick">{{ kicker }}</div>
        <h1>{{ title }}</h1>
      </div>
      <div v-if="$slots.actions" class="page-h__actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>

<script setup lang="ts">
defineProps<{ title: string; kicker?: string }>();
</script>

<style scoped>
.page-h {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}
.page-h__titles {
  flex: 1;
  min-width: 0;
}
.page-h h1 {
  margin: 0;
  font-size: clamp(1.4rem, 4vw, 1.9rem);
  line-height: 1.1;
}
.kick {
  font: 800 0.7rem/1 system-ui;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent-text);
  margin-bottom: 6px;
}
.page-h__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
</style>
