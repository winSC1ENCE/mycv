<script setup lang="ts">
import { ref, watch } from "vue";
import { accessKeyStatus } from "@/composables/useAccessKey";
import { TID } from "../../testids";
import RadioIcon from "../icons/RadioIcon.vue";

const dismissed = ref(false);
// A new outcome (e.g. another ?key= link) shows the notice again.
watch(accessKeyStatus, () => {
  dismissed.value = false;
});
</script>

<template>
  <p
    v-if="accessKeyStatus !== 'none' && !dismissed"
    class="toast"
    :class="accessKeyStatus === 'valid' ? 'ok' : 'bad'"
    role="status"
    data-overlay-keep
    :data-testid="TID.keyNotice"
  >
    <span class="t">
      {{
        accessKeyStatus === "invalid"
          ? $t("radiohome.notice.invalid")
          : $t("radiohome.notice.valid")
      }}
    </span>
    <button
      type="button"
      class="hb"
      :aria-label="$t('radiohome.notice.close')"
      :data-testid="TID.keyNoticeClose"
      @click="dismissed = true"
    >
      <RadioIcon name="x" />
    </button>
  </p>
</template>
