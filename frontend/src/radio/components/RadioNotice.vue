<script setup lang="ts">
import { ref, watch } from "vue";
import { accessKeyStatus } from "@/composables/useAccessKey";

const dismissed = ref(false);
// A new outcome (e.g. another ?key= link) shows the notice again.
watch(accessKeyStatus, () => {
  dismissed.value = false;
});
</script>

<template>
  <p
    v-if="accessKeyStatus !== 'none' && !dismissed"
    class="radio-notice"
    :class="{ 'radio-notice--valid': accessKeyStatus === 'valid' }"
    role="status"
    data-testid="radio-key-notice"
  >
    <span class="radio-notice__text">
      {{
        accessKeyStatus === "invalid"
          ? $t("radioshell.notice.invalid")
          : $t("radioshell.notice.valid")
      }}
    </span>
    <button
      type="button"
      class="radio-btn radio-btn--tool"
      :aria-label="$t('radioshell.notice.close')"
      data-testid="radio-key-notice-close"
      @click="dismissed = true"
    >
      {{ "✕" }}
    </button>
  </p>
</template>
