<script setup lang="ts">
import type { RadioLink } from "../types";

defineProps<{ email?: string; links?: RadioLink[] }>();
</script>

<template>
  <footer
    class="radio-footer"
    :aria-label="$t('radioshell.footer.label')"
    data-testid="radio-footer"
  >
    <router-link :to="{ name: 'privacy' }" data-testid="radio-privacy">
      {{ $t("radioshell.footer.privacy") }}
    </router-link>
    <router-link :to="{ name: 'classic' }" data-testid="radio-classic">
      {{ $t("radioshell.footer.classic") }}
    </router-link>
    <a v-if="email" :href="`mailto:${email}`" data-testid="radio-mail">
      {{ $t("radioshell.footer.email") }}
    </a>
    <a
      v-for="link in links ?? []"
      :key="link.url"
      :href="link.url"
      target="_blank"
      rel="noopener noreferrer"
    >
      {{ link.label }}
    </a>
  </footer>
</template>
