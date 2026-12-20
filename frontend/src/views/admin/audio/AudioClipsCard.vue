<template>
  <AdminCard :title="t('adminAudio.clips.title')" data-testid="audio-clips">
    <p v-if="clips.length === 0" class="empty">{{ t("adminAudio.clips.empty") }}</p>
    <ul v-else class="clips">
      <li
        v-for="clip in clips"
        :key="clip.id"
        class="clip"
        :class="{ orphan: clip.orphan }"
        data-testid="audio-clip"
      >
        <div class="clip__head">
          <b>{{ labelOf(clip.label) }}</b>
          <span class="badge muted">{{ clip.lang.toUpperCase() }}</span>
          <span v-if="clip.orphan" class="badge warn" data-testid="audio-clip-orphan">{{
            t("adminAudio.clips.orphan")
          }}</span>
          <button
            type="button"
            class="btn ghost mini clip__play"
            :aria-pressed="player.playing.value === clip.url"
            @click="player.toggle(clip.url)"
          >
            {{
              player.playing.value === clip.url
                ? t("adminAudio.speech.stop")
                : t("adminAudio.speech.listen")
            }}
          </button>
        </div>
        <details class="clip__more">
          <summary>{{ t("adminAudio.clips.details") }}</summary>
          <p class="clip__text" :title="clip.text">{{ clip.text }}</p>
          <dl class="clip__meta">
            <div>
              <dt>{{ t("adminAudio.clips.voice") }}</dt>
              <dd>{{ clip.voice_id }}</dd>
            </div>
            <div>
              <dt>{{ t("adminAudio.clips.model") }}</dt>
              <dd>{{ clip.model }}</dd>
            </div>
            <div>
              <dt>{{ t("adminAudio.clips.settings") }}</dt>
              <dd>{{ formatSettings(clip.settings) }}</dd>
            </div>
            <div>
              <dt>{{ t("adminAudio.clips.hash") }}</dt>
              <dd>
                <code :title="clip.text_hash">{{ shortHash(clip.text_hash) }}</code>
                <button
                  type="button"
                  class="btn ghost mini"
                  :aria-label="t('adminAudio.clips.copy')"
                  @click="copy(clip.text_hash)"
                >
                  {{ t("adminAudio.clips.copyShort") }}
                </button>
              </dd>
            </div>
            <div>
              <dt>{{ t("adminAudio.clips.date") }}</dt>
              <dd>{{ formatDate(clip.created_at) }}</dd>
            </div>
            <div>
              <dt>{{ t("adminAudio.clips.characters") }}</dt>
              <dd>{{ clip.characters }}</dd>
            </div>
          </dl>
        </details>
      </li>
    </ul>

    <div class="cleanup">
      <template v-if="preview && preview.count > 0">
        <span role="status">{{
          t("adminAudio.clips.cleanupConfirm", { n: preview.count }, preview.count)
        }}</span>
        <button
          type="button"
          class="btn danger"
          :disabled="busy"
          data-testid="audio-cleanup-confirm"
          @click="cleanup"
        >
          {{ t("adminAudio.clips.cleanupYes") }}
        </button>
        <button type="button" class="btn ghost" :disabled="busy" @click="preview = null">
          {{ t("adminAudio.clips.cleanupNo") }}
        </button>
      </template>
      <button
        v-else
        type="button"
        class="btn"
        :disabled="busy"
        data-testid="audio-cleanup"
        @click="loadPreview"
      >
        {{ t("adminAudio.clips.cleanup") }}
      </button>
      <span v-if="note" role="status" class="muted">{{ note }}</span>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </AdminCard>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import { useUndoToast } from "@/composables/useUndoToast";
import { audioApi, type AudioCleanupPreview, type AudioClip } from "@/api/admin/audio";
import { formatSettings, shortHash } from "./audioLogic";
import { useAdminAudioPlayer } from "./audioPlayer";

defineProps<{ clips: AudioClip[]; labelOf: (label: string) => string }>();
const emit = defineEmits<{ changed: [] }>();
const { t, locale } = useI18n();
const player = useAdminAudioPlayer();
const toast = useUndoToast();

const preview = ref<AudioCleanupPreview | null>(null);
const busy = ref(false);
const note = ref("");
const error = ref("");

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(locale.value === "de" ? "de-CH" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

async function copy(hash: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(hash);
    toast.notify(t("adminAudio.clips.copied"));
  } catch {
    toast.notify(t("adminAudio.clips.copyFailed"));
  }
}

async function loadPreview(): Promise<void> {
  busy.value = true;
  note.value = "";
  error.value = "";
  try {
    const next = await audioApi.cleanupPreview();
    if (next.count === 0) note.value = t("adminAudio.clips.cleanupNone");
    preview.value = next.count > 0 ? next : null;
  } catch {
    error.value = t("adminAudio.clips.cleanupFailed");
  } finally {
    busy.value = false;
  }
}

async function cleanup(): Promise<void> {
  busy.value = true;
  error.value = "";
  try {
    const done = await audioApi.cleanup();
    preview.value = null;
    toast.notify(t("adminAudio.clips.cleaned", { n: done.deleted }, done.deleted));
    emit("changed");
  } catch {
    error.value = t("adminAudio.clips.cleanupFailed");
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.clips {
  list-style: none;
  margin: 0 0 14px;
  padding: 0;
  display: grid;
  gap: 10px;
}
.clip {
  border: 1px solid var(--line);
  border-left: 5px solid var(--accent);
  border-radius: 14px;
  padding: 10px 12px;
}
.clip.orphan {
  border-left-color: var(--warn);
}
.clip__play {
  margin-left: auto;
}
.clip__more summary {
  min-height: 44px;
  display: flex;
  align-items: center;
  cursor: pointer;
  color: var(--muted);
  font-size: 0.85rem;
}
.clip__head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.clip__text {
  margin: 6px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
}
.clip__meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 4px 14px;
  margin: 0 0 8px;
  font-size: 0.82rem;
}
.clip__meta dt {
  color: var(--muted);
  font-weight: 700;
}
.clip__meta dd {
  margin: 0;
  overflow-wrap: anywhere;
  display: flex;
  gap: 6px;
  align-items: center;
}
.mini {
  min-height: 32px;
  padding: 0 10px;
  font-size: 0.78rem;
}
.cleanup {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.muted {
  color: var(--muted);
}
.error {
  color: var(--err);
}
</style>
