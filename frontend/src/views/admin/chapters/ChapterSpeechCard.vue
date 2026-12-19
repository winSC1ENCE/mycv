<template>
  <AdminCard :title="t('adminChapters.speech.title')" data-testid="chapter-speech">
    <p class="hint-line">{{ t("adminChapters.speech.hint") }}</p>
    <p v-if="loading" role="status">{{ t("adminChapters.loading") }}</p>
    <div v-else-if="failed" role="alert" class="error">
      {{ t("adminChapters.speech.loadFailed") }}
      <button class="btn" type="button" @click="load">{{ t("adminChapters.speech.retry") }}</button>
    </div>
    <SpeechTextPair
      v-else
      :key="`chapter-speech-${chapterId}-${generation}`"
      kind="chapter"
      :chapter="chapterId"
      :label="t('adminChapters.speech.label')"
      :texts="pair"
      testid="speech-chapter"
      @reload="load"
    />
  </AdminCard>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import { audioApi } from "@/api/admin/audio";
import SpeechTextPair from "@/views/admin/audio/SpeechTextPair.vue";
import { pairsBySlot, slotOf, type SpeechPair } from "@/views/admin/audio/audioLogic";
import { provideAdminAudioPlayer } from "@/views/admin/audio/audioPlayer";

const props = defineProps<{
  chapterId: number;
  /** Version token of the chapter: a change refreshes the states (stale after an edit). */
  revision?: string;
}>();
const { t } = useI18n();
provideAdminAudioPlayer();

const loading = ref(true);
const failed = ref(false);
const generation = ref(0);
const pair = ref<SpeechPair>({});

async function fetchPair(): Promise<SpeechPair> {
  const list = await audioApi.listSpeechTexts({ kind: "chapter", chapter: props.chapterId });
  return pairsBySlot(list).get(slotOf("chapter", "", props.chapterId)) ?? {};
}

async function load(): Promise<void> {
  loading.value = true;
  failed.value = false;
  try {
    pair.value = await fetchPair();
    generation.value += 1;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

/** Refresh the states without remounting the form (edits in progress stay). */
async function refresh(): Promise<void> {
  try {
    pair.value = await fetchPair();
  } catch {
    // The shown state stays until the next change.
  }
}

watch(
  () => props.chapterId,
  () => void load(),
);
watch(
  () => props.revision,
  (next, prev) => {
    if (prev !== undefined && next !== prev) void refresh();
  },
);
</script>

<style scoped>
.hint-line {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 0.88rem;
}
.error {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  color: var(--err);
}
</style>
