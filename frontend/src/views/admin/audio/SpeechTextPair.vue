<template>
  <div class="speech" :data-testid="testid">
    <BiTextField
      :de="drafts.de"
      :en="drafts.en"
      :label="label"
      multiline
      :rows="3"
      :limit="SPEECH_TEXT_MAX_CHARS"
      @update:de="onInput('de', $event)"
      @update:en="onInput('en', $event)"
    />
    <p v-if="tagsHint" class="speech__tags" :data-testid="`${testid}-tags-hint`">
      {{ t("adminAudio.speech.tagsHint") }}
    </p>
    <div class="speech__langs">
      <div v-for="l in AUDIO_LANGS" :key="l" class="speech__lang" :data-lang="l">
        <div class="speech__line">
          <span class="lang-tag">{{ l.toUpperCase() }}</span>
          <span
            class="state"
            :class="`state--${stateOf(l)}`"
            :data-testid="`${testid}-status-${l}`"
            :data-state="stateOf(l)"
          >
            <span class="sr-only">{{
              t("adminAudio.speech.statusOf", { lang: l.toUpperCase() })
            }}</span>
            {{ t(`adminAudio.states.${stateOf(l)}`) }}
          </span>
          <span class="muted">{{
            t(
              "adminAudio.speech.chars",
              { n: drafts[l].length, s: estimateSeconds(drafts[l].length) },
              drafts[l].length,
            )
          }}</span>
          <span v-if="langs && !langs.includes(l)" class="badge muted">{{
            t("adminAudio.speech.langInactive")
          }}</span>
          <span
            v-if="records[l]"
            class="audio"
            :class="`audio--${records[l]?.audio.match}`"
            :data-testid="`${testid}-audio-${l}`"
            :data-match="records[l]?.audio.match"
          >
            <span class="sr-only">{{
              t("adminAudio.speech.audioOf", { lang: l.toUpperCase() })
            }}</span>
            {{ audioText(l) }}
          </span>
        </div>
        <p
          v-if="stateOf(l) === 'stale'"
          class="speech__stale"
          :data-testid="`${testid}-stale-${l}`"
        >
          {{ t(kind === "chapter" ? "adminAudio.speech.staleChapter" : "adminAudio.speech.stale") }}
        </p>
        <div class="speech__acts">
          <button
            v-if="records[l]?.status === 'approved'"
            type="button"
            class="btn ghost"
            :disabled="busy[l]"
            :data-testid="`${testid}-unapprove-${l}`"
            @click="unapprove(l)"
          >
            {{ t("adminAudio.speech.unapprove") }}
            <span class="sr-only">{{ l.toUpperCase() }}</span>
          </button>
          <button
            v-if="records[l]?.status !== 'approved' || stateOf(l) === 'stale'"
            type="button"
            class="btn"
            :disabled="busy[l] || drafts[l].trim() === ''"
            :data-testid="`${testid}-approve-${l}`"
            @click="approve(l)"
          >
            {{ t("adminAudio.speech.approve") }}
            <span class="sr-only">{{ l.toUpperCase() }}</span>
          </button>
          <button
            v-if="stateOf(l) === 'approved' && !offers[l]"
            type="button"
            class="btn"
            :disabled="busy[l]"
            :data-testid="`${testid}-generate-${l}`"
            @click="offer(l)"
          >
            {{ t("adminAudio.speech.generate") }}
            <span class="sr-only">{{ l.toUpperCase() }}</span>
          </button>
          <button
            v-if="records[l]?.clip"
            type="button"
            class="btn ghost"
            :aria-pressed="player.playing.value === records[l]?.clip?.url"
            :data-testid="`${testid}-listen-${l}`"
            @click="listen(l)"
          >
            {{
              player.playing.value === records[l]?.clip?.url
                ? t("adminAudio.speech.stop")
                : t("adminAudio.speech.listen")
            }}
            <span class="sr-only">{{ l.toUpperCase() }}</span>
          </button>
        </div>
        <div v-if="offers[l]" class="speech__offer" :data-testid="`${testid}-offer-${l}`">
          <p v-if="offers[l]?.count === 0" class="muted">
            {{ t("adminAudio.generate.nothing") }}
          </p>
          <template v-else>
            <p>
              {{ offerFacts(l) }}
            </p>
            <p class="muted">
              {{
                t("adminAudio.generate.voice", {
                  voice: offers[l]?.voice_id || "-",
                  model: offers[l]?.model,
                })
              }}
            </p>
          </template>
          <ul v-if="offers[l]?.problems.length" class="speech__problems">
            <li v-for="p in offers[l]?.problems" :key="p">
              {{ t(`adminAudio.generate.problems.${p}`) }}
            </li>
          </ul>
          <div class="speech__acts">
            <button
              type="button"
              class="btn pri"
              :disabled="!offers[l]?.ready || busy[l]"
              :data-testid="`${testid}-generate-confirm-${l}`"
              @click="generate(l)"
            >
              {{ busy[l] ? t("adminAudio.generate.generating") : t("adminAudio.generate.confirm") }}
            </button>
            <button
              type="button"
              class="btn ghost"
              :disabled="busy[l]"
              :data-testid="`${testid}-generate-cancel-${l}`"
              @click="offers[l] = null"
            >
              {{ t("adminAudio.speech.cancel") }}
            </button>
          </div>
        </div>
        <p v-if="messages[l]" class="speech__error" role="alert">{{ messages[l] }}</p>
        <ul
          v-if="warningsOf(l).length"
          class="speech__warn"
          :data-testid="`${testid}-warnings-${l}`"
        >
          <li v-for="w in warningsOf(l)" :key="`${w.type}-${w.phrase}`">
            {{
              t(`adminAudio.speech.repetition.${w.type}`, {
                phrase: w.phrase,
                others: w.other_ids.map(nameOf).join(", "),
              })
            }}
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, watch } from "vue";
import { useI18n } from "vue-i18n";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import { useAutosave } from "@/composables/useAutosave";
import {
  AUDIO_LANGS,
  SPEECH_TEXT_MAX_CHARS,
  audioApi,
  audioErrorCode,
  audioErrorStatus,
  type AudioLang,
  type AudioPlan,
  type RepetitionWarning,
  type SpeechKind,
  type SpeechText,
} from "@/api/admin/audio";
import { estimateSeconds, type SpeechPair } from "./audioLogic";
import { useAdminAudioPlayer } from "./audioPlayer";
import { registerAudioLocales } from "./registerLocales";

/** Shown state: the derived state of the record, or "missing" without one. */
type ShownState = SpeechText["state"] | "missing";

const props = withDefaults(
  defineProps<{
    kind: SpeechKind;
    /** Station/intro key, "all" for the outro, "" for chapters. */
    speechKey?: string;
    chapter?: number | null;
    label: string;
    texts: SpeechPair;
    /** Warnings of the repetition check by speech text id. */
    warnings?: Map<number, RepetitionWarning[]>;
    /** Enabled languages (a hint marks the others). */
    langs?: AudioLang[];
    /** Name of another speech text for the warnings. */
    nameOf?: (id: number) => string;
    testid?: string;
    /** Show the tag hint below the fields (off where the page shows it once). */
    tagsHint?: boolean;
  }>(),
  {
    speechKey: "",
    chapter: null,
    warnings: undefined,
    langs: undefined,
    nameOf: (id: number) => `#${id}`,
    tagsHint: true,
    testid: "speech",
  },
);
const emit = defineEmits<{ saved: [text: SpeechText]; reload: [] }>();

registerAudioLocales();
const { t } = useI18n();
const player = useAdminAudioPlayer();

const records = reactive<Record<AudioLang, SpeechText | null>>({
  de: props.texts.de ?? null,
  en: props.texts.en ?? null,
});
const drafts = reactive<Record<AudioLang, string>>({
  de: records.de?.text ?? "",
  en: records.en?.text ?? "",
});
const messages = reactive<Record<AudioLang, string>>({ de: "", en: "" });
const busy = reactive<Record<AudioLang, boolean>>({ de: false, en: false });
/** Plan of the "generate audio" button, shown for confirmation. */
const offers = reactive<Record<AudioLang, AudioPlan | null>>({ de: null, en: null });
const KNOWN_GENERATE_ERRORS = [
  "invalid_token",
  "no_api_key",
  "no_voice_id",
  "plan_changed",
  "busy",
];

/** A duplicate on create means another tab created the slot: treat it as a conflict. */
function asConflict(err: unknown): unknown {
  return audioErrorCode(err) === "duplicate" ? { response: { status: 409 } } : err;
}

function makeAutosave(lang: AudioLang) {
  return useAutosave<string>(
    async (text) => {
      const current = records[lang];
      let saved: SpeechText;
      try {
        if (current) {
          saved = await audioApi.updateSpeechText(current.id, {
            text,
            expected_updated_at: current.updated_at,
          });
        } else {
          // Nothing to create for a text that was typed and deleted again.
          if (text.trim() === "") return;
          saved = await audioApi.createSpeechText({
            kind: props.kind,
            chapter: props.kind === "chapter" ? props.chapter : null,
            key: props.kind === "chapter" ? "" : props.speechKey,
            lang,
            text,
          });
        }
      } catch (err) {
        throw asConflict(err);
      }
      records[lang] = saved;
      emit("saved", saved);
    },
    { onReload: () => emit("reload") },
  );
}
const saves = { de: makeAutosave("de"), en: makeAutosave("en") };

function onInput(lang: AudioLang, value: string): void {
  drafts[lang] = value;
  messages[lang] = "";
  offers[lang] = null;
  saves[lang].schedule(value);
}

// Newer records from the parent (refresh after a chapter save or generation) replace the local
// ones as long as the text has no unsaved edit.
watch(
  () => props.texts,
  (next) => {
    for (const l of AUDIO_LANGS) {
      const incoming = next[l];
      if (!incoming) continue;
      const local = records[l];
      if (drafts[l].trim() === (local?.text ?? "").trim()) {
        records[l] = incoming;
        drafts[l] = incoming.text;
      }
    }
  },
);

function stateOf(lang: AudioLang): ShownState {
  return records[lang]?.state ?? "missing";
}

/** Audio hint: fits, outdated (with what changed) or none. */
function audioText(lang: AudioLang): string {
  const audio = records[lang]?.audio;
  if (!audio) return "";
  if (audio.match !== "outdated") return t(`adminAudio.speech.audio.${audio.match}`);
  const what = audio.differs.map((d) => t(`adminAudio.speech.audio.differs.${d}`)).join(", ");
  return what
    ? t("adminAudio.speech.audio.outdatedBy", { what })
    : t("adminAudio.speech.audio.outdated");
}

function offerFacts(lang: AudioLang): string {
  const plan = offers[lang];
  if (!plan) return "";
  const parts = [
    t("adminAudio.generate.characters", { n: plan.characters }, plan.characters),
    t("adminAudio.generate.duration", { s: plan.estimated_seconds }),
    plan.estimated_cost === null
      ? t("adminAudio.generate.noPrice")
      : t("adminAudio.generate.cost", {
          cost: plan.estimated_cost.toFixed(2),
          currency: plan.currency,
        }),
  ];
  return parts.join(", ");
}

/** Plan the clip of this entry and show it for confirmation. */
async function offer(lang: AudioLang): Promise<void> {
  const record = records[lang];
  if (!record) return;
  messages[lang] = "";
  busy[lang] = true;
  try {
    offers[lang] = await audioApi.plan({ speech_text: record.id });
  } catch {
    messages[lang] = t("adminAudio.generate.planFailed");
  } finally {
    busy[lang] = false;
  }
}

/** Generate the confirmed clip, then reload the entries. */
async function generate(lang: AudioLang): Promise<void> {
  const plan = offers[lang];
  if (!plan?.ready) return;
  messages[lang] = "";
  busy[lang] = true;
  try {
    await audioApi.generate(plan.token);
    offers[lang] = null;
    // The reload brings the new clip: the audio hint turns to "fits".
    emit("reload");
  } catch (err) {
    const code = audioErrorCode(err);
    messages[lang] =
      code && KNOWN_GENERATE_ERRORS.includes(code)
        ? t(`adminAudio.generate.errors.${code}`)
        : t("adminAudio.generate.errors.failed");
    if (code !== "no_api_key") offers[lang] = null;
  } finally {
    busy[lang] = false;
  }
}

function warningsOf(lang: AudioLang): RepetitionWarning[] {
  const id = records[lang]?.id;
  return id !== undefined ? (props.warnings?.get(id) ?? []) : [];
}

function failure(err: unknown): string {
  if (audioErrorCode(err) === "empty_text") return t("adminAudio.speech.emptyText");
  if (audioErrorStatus(err) === 409) return t("adminAudio.speech.conflict");
  return t("adminAudio.speech.failed");
}

async function run(lang: AudioLang, action: (record: SpeechText) => Promise<SpeechText>) {
  messages[lang] = "";
  busy[lang] = true;
  try {
    await saves[lang].flush();
    const record = records[lang];
    if (saves[lang].status.value === "error" || !record) {
      messages[lang] = record ? t("adminAudio.speech.failed") : t("adminAudio.speech.emptyText");
      return;
    }
    const saved = await action(record);
    records[lang] = saved;
    emit("saved", saved);
  } catch (err) {
    messages[lang] = failure(err);
  } finally {
    busy[lang] = false;
  }
}

function approve(lang: AudioLang): Promise<void> {
  return run(lang, (r) => audioApi.approve(r.id, r.updated_at));
}

function unapprove(lang: AudioLang): Promise<void> {
  return run(lang, (r) => audioApi.unapprove(r.id));
}

function listen(lang: AudioLang): void {
  const url = records[lang]?.clip?.url;
  if (url) player.toggle(url);
}

const nameOf = (id: number): string => props.nameOf(id);
</script>

<style scoped>
.speech {
  padding: 12px 0 4px;
  border-top: 1px solid var(--line);
}
.speech:first-of-type {
  border-top: 0;
  padding-top: 0;
}
.speech__langs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.speech__lang {
  display: grid;
  gap: 6px;
  align-content: start;
}
.speech__line {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 0.85rem;
}
.lang-tag {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--muted);
}
.muted {
  color: var(--muted);
}
.state {
  font-size: 0.75rem;
  font-weight: 800;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--line);
  color: var(--ink);
}
.state--draft {
  background: var(--warn-soft);
  color: var(--warn);
}
.state--approved {
  background: var(--surface);
  border: 1px solid var(--accent);
  color: var(--accent-text);
}
.state--generated {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.state--stale {
  background: var(--warn-soft);
  border: 1px solid var(--err);
  color: var(--warn);
}
.speech__acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.speech__tags {
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
}
/* Audio hint: own small pill next to the text state (fits / outdated / none). */
.audio {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px dashed var(--line);
  color: var(--muted);
}
.audio--current {
  border-style: solid;
  border-color: var(--accent);
  color: var(--accent-text);
}
.audio--outdated {
  border-style: solid;
  border-color: var(--err);
  color: var(--err);
}
.speech__offer {
  margin: 4px 0 8px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  font-size: 0.88rem;
}
.speech__offer p {
  margin: 0 0 6px;
}
.speech__problems {
  margin: 0 0 8px;
  padding-left: 18px;
  color: var(--warn);
}
.speech__stale,
.speech__error {
  margin: 0;
  font-size: 0.85rem;
  color: var(--err);
}
.speech__warn {
  margin: 0;
  padding-left: 18px;
  font-size: 0.82rem;
  color: var(--warn);
}
@media (max-width: 720px) {
  .speech__langs {
    grid-template-columns: 1fr;
  }
}
</style>
