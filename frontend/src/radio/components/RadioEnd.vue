<script setup lang="ts">
defineProps<{ email?: string }>();
const emit = defineEmits<{ (e: "restart"): void }>();
</script>

<template>
  <section id="radio-end" class="radio-end" aria-labelledby="radio-end-h" data-testid="radio-end">
    <h3 id="radio-end-h">{{ $t("radiomedia.end.title") }}</h3>
    <p>{{ $t("radiomedia.end.text") }}</p>
    <ul class="radio-end__links">
      <li v-if="email">
        <a :href="`mailto:${email}`" data-testid="radio-end-mail">
          {{ $t("radiomedia.end.contact") }}
        </a>
      </li>
      <li>
        <router-link :to="{ name: 'privacy' }" data-testid="radio-end-privacy">
          {{ $t("radiomedia.end.privacy") }}
        </router-link>
      </li>
      <li>
        <button
          type="button"
          class="radio-btn radio-btn--tool radio-end__restart"
          data-testid="radio-end-restart"
          @click="emit('restart')"
        >
          {{ $t("radiomedia.end.restart") }}
        </button>
      </li>
    </ul>
    <p class="radio-note radio-note--small" data-testid="radio-end-language">
      {{ $t("radiomedia.end.language") }}
    </p>
  </section>
</template>
