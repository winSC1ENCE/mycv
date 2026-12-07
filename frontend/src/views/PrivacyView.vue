<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { usePageMeta } from "@/composables/usePageMeta";

const { t } = useI18n();

const sections = ["overview", "key", "logs", "hosting", "contact", "legal"] as const;

usePageMeta({
  title: () => t("privacy.title"),
  description: () => t("privacy.description"),
});
</script>

<template>
  <section class="section privacy">
    <div class="container privacy__inner">
      <h1>{{ t("privacy.title") }}</h1>
      <p class="privacy__draft">{{ t("privacy.draft") }}</p>
      <section v-for="id in sections" :key="id">
        <h2>{{ t(`privacy.sections.${id}.title`) }}</h2>
        <p>{{ t(`privacy.sections.${id}.body`) }}</p>
      </section>
      <router-link class="button" :to="{ name: 'home' }">
        {{ t("privacy.backHome") }}
      </router-link>
    </div>
  </section>
</template>

<style scoped>
.privacy__inner {
  max-width: 70ch;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.privacy__draft {
  color: var(--color-fg-muted);
  font-style: italic;
}
</style>
