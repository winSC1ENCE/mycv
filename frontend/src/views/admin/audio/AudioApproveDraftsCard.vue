<template>
  <AdminCard :title="t('adminAudio.approveDrafts.title')" data-testid="audio-approve-drafts">
    <p class="hint-line">{{ t("adminAudio.approveDrafts.hint") }}</p>
    <button
      v-if="count === null"
      type="button"
      class="btn"
      :disabled="busy"
      data-testid="audio-approve-drafts-count"
      @click="preview"
    >
      {{ busy ? t("adminAudio.approveDrafts.counting") : t("adminAudio.approveDrafts.count") }}
    </button>
    <template v-else>
      <p class="facts" data-testid="audio-approve-drafts-found">
        {{
          count === 0
            ? t("adminAudio.approveDrafts.none")
            : t("adminAudio.approveDrafts.found", { n: count }, count)
        }}
      </p>
      <div class="actions">
        <button
          v-if="count > 0"
          type="button"
          class="btn pri"
          :disabled="busy"
          data-testid="audio-approve-drafts-confirm"
          @click="approve"
        >
          {{
            busy ? t("adminAudio.approveDrafts.approving") : t("adminAudio.approveDrafts.confirm")
          }}
        </button>
        <button
          type="button"
          class="btn"
          :disabled="busy"
          data-testid="audio-approve-drafts-cancel"
          @click="count = null"
        >
          {{ t("adminAudio.approveDrafts.cancel") }}
        </button>
      </div>
    </template>
    <p v-if="result" class="ok" role="status" data-testid="audio-approve-drafts-result">
      {{ result }}
    </p>
    <p v-if="error" class="error" role="alert" data-testid="audio-approve-drafts-error">
      {{ error }}
    </p>
  </AdminCard>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import { audioApi } from "@/api/admin/audio";

const emit = defineEmits<{ approved: [] }>();
const { t } = useI18n();

const count = ref<number | null>(null);
const busy = ref(false);
const result = ref("");
const error = ref("");

async function preview(): Promise<void> {
  busy.value = true;
  result.value = "";
  error.value = "";
  try {
    count.value = (await audioApi.approveDrafts(true)).count;
  } catch {
    error.value = t("adminAudio.approveDrafts.failed");
  } finally {
    busy.value = false;
  }
}

async function approve(): Promise<void> {
  busy.value = true;
  error.value = "";
  try {
    const done = await audioApi.approveDrafts(false);
    result.value = t("adminAudio.approveDrafts.done", { n: done.count }, done.count);
    count.value = null;
    emit("approved");
  } catch {
    error.value = t("adminAudio.approveDrafts.failed");
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.hint-line {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 0.85rem;
}
.facts {
  margin: 0 0 12px;
  font-weight: 700;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.ok {
  margin: 12px 0 0;
  color: var(--accent-text);
  font-weight: 700;
}
.error {
  margin: 12px 0 0;
  color: var(--err);
  font-weight: 700;
}
</style>
