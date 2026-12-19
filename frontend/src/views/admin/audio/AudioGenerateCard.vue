<template>
  <AdminCard :title="t('adminAudio.generate.title')" data-testid="audio-generate">
    <p class="hint-line">{{ t("adminAudio.generate.hint") }}</p>
    <div class="scope">
      <div class="field">
        <span class="lbl">{{ t("adminAudio.generate.scopeKind") }}</span>
        <SegControl
          v-model="kind"
          :options="kindOptions"
          mini
          :aria-label="t('adminAudio.generate.scopeKind')"
        />
      </div>
      <div v-if="kind === 'chapter'" class="field">
        <span class="lbl">{{ t("adminAudio.generate.scopeChapterKind") }}</span>
        <SegControl
          v-model="chapterKind"
          :options="chapterKindOptions"
          mini
          :aria-label="t('adminAudio.generate.scopeChapterKind')"
        />
      </div>
      <div class="field">
        <span class="lbl">{{ t("adminAudio.generate.scopeLang") }}</span>
        <SegControl
          v-model="lang"
          :options="langOptions"
          mini
          :aria-label="t('adminAudio.generate.scopeLang')"
        />
      </div>
    </div>
    <button
      type="button"
      class="btn"
      :disabled="planning || generating"
      data-testid="audio-plan"
      @click="calculate"
    >
      {{ planning ? t("adminAudio.generate.planning") : t("adminAudio.generate.plan") }}
    </button>

    <div v-if="plan" class="plan" data-testid="audio-plan-result">
      <ul class="facts">
        <li data-testid="audio-plan-count">
          {{ t("adminAudio.generate.count", { n: plan.count }, plan.count) }}
        </li>
        <li>{{ t("adminAudio.generate.characters", { n: plan.characters }, plan.characters) }}</li>
        <li>{{ t("adminAudio.generate.duration", { s: plan.estimated_seconds }) }}</li>
        <li data-testid="audio-plan-cost">
          {{
            plan.estimated_cost === null
              ? t("adminAudio.generate.noPrice")
              : t("adminAudio.generate.cost", {
                  cost: plan.estimated_cost.toFixed(2),
                  currency: plan.currency,
                })
          }}
        </li>
        <li v-if="plan.cached">
          {{ t("adminAudio.generate.cached", { n: plan.cached }, plan.cached) }}
        </li>
      </ul>
      <p class="muted">
        {{ t("adminAudio.generate.voice", { voice: plan.voice_id || "-", model: plan.model }) }}
      </p>
      <ul v-if="plan.problems.length" class="problems">
        <li
          v-for="p in plan.problems"
          :key="p"
          :class="p === 'no_voice_id' ? 'blocker' : 'note'"
          :data-testid="`audio-problem-${p}`"
        >
          {{ t(`adminAudio.generate.problems.${p}`) }}
        </li>
      </ul>
      <p v-if="plan.count === 0" class="muted">{{ t("adminAudio.generate.nothing") }}</p>
      <details v-else class="items">
        <summary>{{ t("adminAudio.generate.items") }}</summary>
        <ul>
          <li v-for="item in plan.items" :key="item.speech_text_id">
            {{ labelOf(item.label) }} {{ item.lang.toUpperCase() }}:
            {{ t("adminAudio.generate.characters", { n: item.characters }, item.characters) }}
          </li>
        </ul>
      </details>
      <button
        type="button"
        class="btn pri"
        :disabled="!plan.ready || generating"
        data-testid="audio-generate-confirm"
        @click="generate"
      >
        {{ generating ? t("adminAudio.generate.generating") : t("adminAudio.generate.confirm") }}
      </button>
    </div>

    <p v-if="result" class="ok" role="status" data-testid="audio-generate-result">
      {{ result }}
    </p>
    <p v-if="error" class="error" role="alert" data-testid="audio-generate-error">{{ error }}</p>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import {
  AUDIO_LANGS,
  audioApi,
  audioErrorCode,
  type AudioLang,
  type AudioPlan,
  type ChapterKindFilter,
  type SpeechKind,
} from "@/api/admin/audio";

const SPEECH_KINDS: SpeechKind[] = ["chapter", "station", "intro", "outro"];
const CHAPTER_KINDS: ChapterKindFilter[] = ["work", "education", "hobby", "project", "milestone"];
const KNOWN_ERRORS = ["invalid_token", "no_api_key", "no_voice_id", "plan_changed", "busy"];

defineProps<{ labelOf: (label: string) => string }>();
const emit = defineEmits<{ generated: [] }>();
const { t } = useI18n();

const kind = ref<SpeechKind | "">("");
const chapterKind = ref<ChapterKindFilter | "">("");
const lang = ref<AudioLang | "">("");
const plan = ref<AudioPlan | null>(null);
const planning = ref(false);
const generating = ref(false);
const result = ref("");
const error = ref("");

const all = computed(() => t("adminAudio.generate.all"));
const kindOptions = computed(() => [
  { value: "" as const, label: all.value },
  ...SPEECH_KINDS.map((k) => ({ value: k, label: t(`adminAudio.generate.kinds.${k}`) })),
]);
const chapterKindOptions = computed(() => [
  { value: "" as const, label: all.value },
  ...CHAPTER_KINDS.map((k) => ({ value: k, label: t(`adminAudio.intros.${k}`) })),
]);
const langOptions = computed(() => [
  { value: "" as const, label: all.value },
  ...AUDIO_LANGS.map((l) => ({ value: l, label: l.toUpperCase() })),
]);

// A plan belongs to its scope: changing the scope drops it.
watch([kind, chapterKind, lang], () => {
  plan.value = null;
  result.value = "";
  error.value = "";
});

async function calculate(): Promise<void> {
  planning.value = true;
  result.value = "";
  error.value = "";
  try {
    plan.value = await audioApi.plan({
      kind: kind.value || undefined,
      chapter_kind: kind.value === "chapter" ? chapterKind.value || undefined : undefined,
      lang: lang.value || undefined,
    });
  } catch {
    plan.value = null;
    error.value = t("adminAudio.generate.planFailed");
  } finally {
    planning.value = false;
  }
}

async function generate(): Promise<void> {
  const current = plan.value;
  if (!current?.ready) return;
  generating.value = true;
  result.value = "";
  error.value = "";
  try {
    const done = await audioApi.generate(current.token);
    const parts = [
      t("adminAudio.generate.done", { n: done.count, chars: done.characters }, done.count),
    ];
    // One request stops at its time budget; the rest needs a new plan and confirmation.
    if (done.remaining > 0) {
      parts.push(t("adminAudio.generate.remaining", { n: done.remaining }, done.remaining));
    }
    result.value = parts.join(" ");
    plan.value = null;
    emit("generated");
  } catch (err) {
    const code = audioErrorCode(err);
    if (code === "provider_error") {
      const generated = (err as { response?: { data?: { generated?: unknown[] } } }).response?.data
        ?.generated;
      const n = Array.isArray(generated) ? generated.length : 0;
      error.value = t("adminAudio.generate.errors.provider_error", { n }, n);
      if (n > 0) emit("generated");
    } else if (code && KNOWN_ERRORS.includes(code)) {
      error.value = t(`adminAudio.generate.errors.${code}`);
    } else {
      error.value = t("adminAudio.generate.errors.failed");
    }
    // A used or outdated token must not be sent again (the dry run keeps the plan visible).
    if (code !== "no_api_key") plan.value = null;
  } finally {
    generating.value = false;
  }
}
</script>

<style scoped>
.hint-line,
.muted {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 0.85rem;
}
.scope {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
}
.lbl {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
}
.plan {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
  font-weight: 700;
}
.problems {
  margin: 0 0 12px;
  padding-left: 18px;
}
.blocker {
  color: var(--err);
  font-weight: 700;
}
.note {
  color: var(--warn);
}
.items {
  margin: 0 0 12px;
  font-size: 0.88rem;
}
.items summary {
  min-height: 44px;
  display: flex;
  align-items: center;
  cursor: pointer;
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
