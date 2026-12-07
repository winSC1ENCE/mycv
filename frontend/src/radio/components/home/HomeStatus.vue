<script setup lang="ts">
import { ref, watch } from "vue";
import RadioIcon from "../icons/RadioIcon.vue";

const props = defineProps<{ loading: boolean; error: boolean }>();
const dismissed = ref(false);
watch(
  () => props.error,
  () => {
    dismissed.value = false;
  },
);
</script>

<template>
  <!-- The skeleton itself is drawn by the boxes; this announces the state. -->
  <div class="sr" role="status" aria-live="polite">
    {{ loading ? $t("radiohome.status.loading") : "" }}
  </div>
  <p v-if="error && !dismissed" class="toast bad" role="alert">
    <span class="t">{{ $t("radiohome.status.error") }}</span>
    <button
      type="button"
      class="hb"
      :aria-label="$t('radiohome.status.close')"
      @click="dismissed = true"
    >
      <RadioIcon name="x" />
    </button>
  </p>
</template>
