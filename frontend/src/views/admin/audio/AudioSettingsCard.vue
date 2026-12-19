<template>
  <AdminCard :title="t('adminAudio.settings.title')" data-testid="audio-settings">
    <div class="switches">
      <SwitchToggle
        v-model="form.radio_audio_show_enabled"
        :label="t('adminAudio.settings.show')"
        data-testid="audio-show-enabled"
      />
      <SwitchToggle
        v-model="form.radio_audio_timetravel_enabled"
        :label="t('adminAudio.settings.timetravel')"
        data-testid="audio-timetravel-enabled"
      />
    </div>
    <p class="hint-line">{{ t("adminAudio.settings.switchesHint") }}</p>
    <div class="row2">
      <div class="field" :class="{ invalid: !!voiceError }">
        <label for="audio-voice">{{ t("adminAudio.settings.voiceId") }}</label>
        <input
          id="audio-voice"
          v-model.trim="form.radio_voice_id"
          type="text"
          maxlength="64"
          autocomplete="off"
          spellcheck="false"
          data-testid="audio-voice"
        />
        <span v-if="voiceError" class="error" role="alert">{{ voiceError }}</span>
        <span v-else class="hint">{{ t("adminAudio.settings.voiceIdHint") }}</span>
      </div>
      <div class="field" :class="{ invalid: !!modelError }">
        <label for="audio-model">{{ t("adminAudio.settings.model") }}</label>
        <input
          id="audio-model"
          v-model.trim="form.radio_audio_model"
          type="text"
          maxlength="64"
          autocomplete="off"
          spellcheck="false"
          :placeholder="DEFAULT_AUDIO_MODEL"
          data-testid="audio-model"
        />
        <span v-if="modelError" class="error" role="alert">{{ modelError }}</span>
        <span v-else class="hint">{{
          t("adminAudio.settings.modelHint", { model: DEFAULT_AUDIO_MODEL })
        }}</span>
      </div>
    </div>
    <div class="field">
      <span id="audio-langs" class="lbl">{{ t("adminAudio.settings.langs") }}</span>
      <div class="chips" role="group" aria-labelledby="audio-langs">
        <ChipToggle
          v-for="l in AUDIO_LANGS"
          :key="l"
          :model-value="form.radio_audio_langs.includes(l)"
          :disabled="isLastLang(l)"
          :data-testid="`audio-lang-${l}`"
          @update:model-value="toggleLang(l, $event)"
        >
          {{ l.toUpperCase() }}
        </ChipToggle>
      </div>
      <span class="hint">{{ t("adminAudio.settings.langsHint") }}</span>
    </div>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useAutosave } from "@/composables/useAutosave";
import {
  AUDIO_LANGS,
  DEFAULT_AUDIO_MODEL,
  audioApi,
  type AudioLang,
  type AudioSettings,
} from "@/api/admin/audio";
import { fieldErrorsOf, type FieldErrors } from "@/api/adminChapters";

const VOICE_RE = /^[A-Za-z0-9]*$/;
const MODEL_RE = /^[a-z0-9_]+$/;

type Form = Omit<AudioSettings, "updated_at">;

const props = defineProps<{ settings: AudioSettings }>();
const emit = defineEmits<{ saved: [settings: AudioSettings]; reload: [] }>();
const { t } = useI18n();

function fromSettings(s: AudioSettings): Form {
  return {
    radio_audio_show_enabled: s.radio_audio_show_enabled,
    radio_audio_timetravel_enabled: s.radio_audio_timetravel_enabled,
    radio_voice_id: s.radio_voice_id,
    radio_audio_model: s.radio_audio_model,
    radio_audio_langs: AUDIO_LANGS.filter((l) => s.radio_audio_langs.includes(l)),
  };
}

const form = reactive<Form>(fromSettings(props.settings));
let version = props.settings.updated_at;
const serverErrors = ref<FieldErrors | null>(null);

const voiceError = computed(() => {
  if (!VOICE_RE.test(form.radio_voice_id)) return t("adminAudio.settings.voiceIdInvalid");
  return serverErrors.value?.radio_voice_id?.join(" ") ?? "";
});
const modelError = computed(() => {
  if (!MODEL_RE.test(form.radio_audio_model)) return t("adminAudio.settings.modelInvalid");
  return serverErrors.value?.radio_audio_model?.join(" ") ?? "";
});

const autosave = useAutosave<Form>(
  async (value) => {
    serverErrors.value = null;
    try {
      const saved = await audioApi.updateSettings({ ...value, expected_updated_at: version });
      version = saved.updated_at;
      emit("saved", saved);
    } catch (err) {
      serverErrors.value = fieldErrorsOf(err);
      throw err;
    }
  },
  { onReload: () => emit("reload") },
);

watch(
  form,
  (value) => {
    if (!VOICE_RE.test(value.radio_voice_id) || !MODEL_RE.test(value.radio_audio_model)) {
      autosave.cancel();
      return;
    }
    autosave.schedule({ ...value, radio_audio_langs: [...value.radio_audio_langs] });
  },
  { deep: true },
);

function isLastLang(lang: AudioLang): boolean {
  return form.radio_audio_langs.length === 1 && form.radio_audio_langs[0] === lang;
}

function toggleLang(lang: AudioLang, on: boolean): void {
  const next = on
    ? [...form.radio_audio_langs, lang]
    : form.radio_audio_langs.filter((l) => l !== lang);
  if (next.length === 0) return;
  form.radio_audio_langs = AUDIO_LANGS.filter((l) => next.includes(l));
}
</script>

<style scoped>
.switches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
}
.hint-line {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 0.85rem;
}
.lbl {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
}
.error {
  color: var(--err);
  font-size: 0.8rem;
}
</style>
