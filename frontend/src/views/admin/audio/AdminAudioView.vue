<template>
  <AdminPage :title="t('adminAudio.title')" :kicker="t('adminAudio.kicker')">
    <p v-if="loading" role="status">{{ t("adminAudio.loading") }}</p>
    <div v-else-if="loadFailed || !settings" class="empty" role="alert">
      <p>{{ t("adminAudio.loadFailed") }}</p>
      <button class="btn" type="button" @click="load">{{ t("adminAudio.retry") }}</button>
    </div>
    <div v-else class="audio-page">
      <AudioSettingsCard
        :key="`settings-${generation}`"
        :settings="settings"
        @saved="onSettingsSaved"
        @reload="load"
      />

      <AdminCard :title="t('adminAudio.show.title')" data-testid="audio-show">
        <p class="hint-line">{{ t("adminAudio.show.hint") }}</p>
        <SpeechTextPair
          v-for="key in STATION_KEYS"
          :key="`station-${key}-${generation}`"
          kind="station"
          :speech-key="key"
          :label="t(`adminAudio.stations.${key}`)"
          :texts="pairOf('station', key)"
          :warnings="warnings"
          :langs="settings.radio_audio_langs"
          :name-of="nameOf"
          :testid="`speech-station-${key}`"
          @saved="onTextSaved"
          @reload="load"
        />
      </AdminCard>

      <AdminCard :title="t('adminAudio.introOutro.title')" data-testid="audio-intro-outro">
        <p class="hint-line">{{ t("adminAudio.introOutro.hint") }}</p>
        <SpeechTextPair
          v-for="key in INTRO_KEYS"
          :key="`intro-${key}-${generation}`"
          kind="intro"
          :speech-key="key"
          :label="t('adminAudio.labels.intro', { name: t(`adminAudio.intros.${key}`) })"
          :texts="pairOf('intro', key)"
          :warnings="warnings"
          :langs="settings.radio_audio_langs"
          :name-of="nameOf"
          :testid="`speech-intro-${key}`"
          @saved="onTextSaved"
          @reload="load"
        />
        <SpeechTextPair
          :key="`outro-${generation}`"
          kind="outro"
          speech-key="all"
          :label="t('adminAudio.labels.outro')"
          :texts="pairOf('outro', 'all')"
          :warnings="warnings"
          :langs="settings.radio_audio_langs"
          :name-of="nameOf"
          testid="speech-outro-all"
          @saved="onTextSaved"
          @reload="load"
        />
      </AdminCard>

      <AdminCard :title="t('adminAudio.chapters.title')" data-testid="audio-chapters">
        <div v-if="summary" class="counts" data-testid="audio-counts">
          <span v-for="c in countItems" :key="c.key" class="count" :class="`count--${c.key}`">
            <span>{{ c.label }}</span>
            <b>{{ c.value }}</b>
          </span>
        </div>
        <p class="hint-line">{{ t("adminAudio.chapters.hint") }}</p>
        <p v-if="chapterIssues.length === 0" class="empty">
          {{ t("adminAudio.chapters.allDone") }}
        </p>
        <ul v-else class="issues">
          <li v-for="row in chapterIssues" :key="row.id" data-testid="audio-chapter-issue">
            <RouterLink :to="{ name: 'admin-chapter', params: { id: row.id } }">
              {{ row.title }}
            </RouterLink>
            <span v-if="row.stale.length" class="badge warn">{{
              t("adminAudio.chapters.stale", { langs: langList(row.stale) })
            }}</span>
            <span v-if="row.missing.length" class="badge muted">{{
              t("adminAudio.chapters.missing", { langs: langList(row.missing) })
            }}</span>
          </li>
        </ul>
      </AdminCard>

      <AdminCard :title="t('adminAudio.repetitions.title')" data-testid="audio-repetitions">
        <p class="hint-line">{{ t("adminAudio.repetitions.hint") }}</p>
        <p v-if="repetitionFailed" class="error" role="alert">
          {{ t("adminAudio.repetitions.failed") }}
        </p>
        <template v-else>
          <section v-for="l in AUDIO_LANGS" :key="l" class="rep-lang">
            <h3>{{ t("adminAudio.repetitions.lang", { lang: l.toUpperCase() }) }}</h3>
            <p v-if="repetitionsOf(l).length === 0" class="muted">
              {{ t("adminAudio.repetitions.none") }}
            </p>
            <ul v-else>
              <li v-for="r in repetitionsOf(l)" :key="r.id" data-testid="audio-repetition">
                <b>{{ nameOf(r.id) }}</b>
                <ul>
                  <li v-for="w in r.warnings" :key="`${w.type}-${w.phrase}`">
                    {{
                      t(`adminAudio.speech.repetition.${w.type}`, {
                        phrase: w.phrase,
                        others: w.other_ids.map(nameOf).join(", "),
                      })
                    }}
                  </li>
                </ul>
              </li>
            </ul>
          </section>
        </template>
      </AdminCard>

      <AudioApproveDraftsCard @approved="refreshAll" />

      <AudioGenerateCard :label-of="labelOf" @generated="refreshAll" />

      <AudioClipsCard :clips="clips" :label-of="labelOf" @changed="refreshAll" />
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import {
  AUDIO_LANGS,
  INTRO_KEYS,
  STATION_KEYS,
  audioApi,
  type AudioClip,
  type AudioLang,
  type AudioSettings,
  type AudioSummary,
  type RepetitionReport,
  type RepetitionResult,
  type SpeechKind,
  type SpeechState,
  type SpeechText,
} from "@/api/admin/audio";
import { adminChapterApi, type AdminChapter } from "@/api/adminChapters";
import AudioClipsCard from "./AudioClipsCard.vue";
import AudioApproveDraftsCard from "./AudioApproveDraftsCard.vue";
import AudioGenerateCard from "./AudioGenerateCard.vue";
import AudioSettingsCard from "./AudioSettingsCard.vue";
import SpeechTextPair from "./SpeechTextPair.vue";
import {
  chapterRows,
  pairsBySlot,
  parseLabel,
  slotOf,
  warningsById,
  type SpeechPair,
} from "./audioLogic";
import { provideAdminAudioPlayer } from "./audioPlayer";
import { registerAudioLocales } from "./registerLocales";

registerAudioLocales();
const { t, locale } = useI18n();
provideAdminAudioPlayer();

const STATES: SpeechState[] = ["draft", "approved", "generated", "stale"];

const loading = ref(true);
const loadFailed = ref(false);
/** Bumped on every full load: remounts the forms after a conflict reload. */
const generation = ref(0);
const settings = ref<AudioSettings | null>(null);
const texts = ref<SpeechText[]>([]);
const summary = ref<AudioSummary | null>(null);
const repetitions = ref<RepetitionReport | null>(null);
const repetitionFailed = ref(false);
const clips = ref<AudioClip[]>([]);
const chapters = ref<AdminChapter[]>([]);

async function load(): Promise<void> {
  loading.value = true;
  loadFailed.value = false;
  try {
    const [s, list, sum, cl, ch] = await Promise.all([
      audioApi.getSettings(),
      audioApi.listSpeechTexts(),
      audioApi.summary(),
      audioApi.clips(),
      adminChapterApi.list(),
    ]);
    settings.value = s;
    texts.value = list;
    summary.value = sum;
    clips.value = cl;
    chapters.value = ch;
    generation.value += 1;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
  await loadRepetitions();
}
onMounted(load);

async function loadRepetitions(): Promise<void> {
  try {
    repetitions.value = await audioApi.repetitions();
    repetitionFailed.value = false;
  } catch {
    repetitionFailed.value = true;
  }
}

async function loadSummary(): Promise<void> {
  try {
    summary.value = await audioApi.summary();
  } catch {
    // The counters keep their last value; the next save tries again.
  }
}

/** After generating or cleaning up: states, clips and counters change. */
async function refreshAll(): Promise<void> {
  try {
    const [list, cl] = await Promise.all([audioApi.listSpeechTexts(), audioApi.clips()]);
    texts.value = list;
    clips.value = cl;
  } catch {
    // Keep the current lists; the counters below still refresh.
  }
  await loadSummary();
}

const pairs = computed(() => pairsBySlot(texts.value));
const byId = computed(() => new Map(texts.value.map((st) => [st.id, st])));
const warnings = computed(() => warningsById(repetitions.value ? [repetitions.value] : []));

function pairOf(kind: SpeechKind, key: string): SpeechPair {
  return pairs.value.get(slotOf(kind, key, null)) ?? {};
}

function onTextSaved(saved: SpeechText): void {
  const index = texts.value.findIndex((st) => st.id === saved.id);
  texts.value =
    index < 0 ? [...texts.value, saved] : texts.value.map((st, i) => (i === index ? saved : st));
  void loadRepetitions();
  void loadSummary();
}

function onSettingsSaved(next: AudioSettings): void {
  settings.value = next;
  void loadSummary();
}

function chapterName(id: number, fallback = ""): string {
  const chapter = chapters.value.find((c) => c.id === id);
  if (chapter) {
    const title = locale.value === "de" ? chapter.title_de || chapter.title : chapter.title;
    if (title || chapter.title_de) return title || chapter.title_de;
  }
  return fallback || `#${id}`;
}

function slotName(st: SpeechText): string {
  switch (st.kind) {
    case "chapter":
      return t("adminAudio.labels.chapter", {
        title: chapterName(st.chapter ?? 0, st.chapter_title),
      });
    case "station":
      return t("adminAudio.labels.station", { name: t(`adminAudio.stations.${st.key}`) });
    case "intro":
      return t("adminAudio.labels.intro", { name: t(`adminAudio.intros.${st.key}`) });
    default:
      return t("adminAudio.labels.outro");
  }
}

/** Name of a speech text with its language, for warnings. */
function nameOf(id: number): string {
  const st = byId.value.get(id);
  return st ? `${slotName(st)} ${st.lang.toUpperCase()}` : `#${id}`;
}

/** Translate a language-neutral backend label (plan items and clips). */
function labelOf(label: string): string {
  const parsed = parseLabel(label);
  switch (parsed.kind) {
    case "chapter":
      return t("adminAudio.labels.chapter", { title: chapterName(parsed.id) });
    case "station":
      return t("adminAudio.labels.station", { name: t(`adminAudio.stations.${parsed.key}`) });
    case "intro":
      return t("adminAudio.labels.intro", { name: t(`adminAudio.intros.${parsed.key}`) });
    case "outro":
      return t("adminAudio.labels.outro");
    case "none":
      return t("adminAudio.labels.none");
    default:
      return parsed.text;
  }
}

const countItems = computed(() => {
  const s = summary.value;
  if (!s) return [];
  return [
    ...STATES.map((state) => ({
      key: state,
      label: t(`adminAudio.states.${state}`),
      value: s.counts[state] ?? 0,
    })),
    { key: "missing", label: t("adminAudio.states.missing"), value: s.missing },
    { key: "clips", label: t("adminAudio.chapters.clips"), value: s.clips },
    { key: "orphans", label: t("adminAudio.chapters.orphans"), value: s.orphan_clips },
  ];
});

const chapterIssues = computed(() =>
  chapterRows(
    chapters.value,
    texts.value,
    settings.value?.radio_audio_langs ?? [...AUDIO_LANGS],
    locale.value,
  ),
);

function langList(langs: AudioLang[]): string {
  return langs.map((l) => l.toUpperCase()).join(", ");
}

function repetitionsOf(lang: AudioLang): RepetitionResult[] {
  return (repetitions.value?.results ?? []).filter((r) => byId.value.get(r.id)?.lang === lang);
}
</script>

<style scoped>
.audio-page {
  display: grid;
  gap: 16px;
}
.hint-line,
.muted {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 0.88rem;
}
.counts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}
.count {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.issues {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
}
.issues li {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-height: 44px;
}
.issues a {
  color: var(--accent-text);
  font-weight: 700;
}
.rep-lang h3 {
  margin: 8px 0 6px;
  font-size: 0.95rem;
}
.rep-lang ul {
  margin: 0;
  padding-left: 18px;
}
.rep-lang ul ul {
  color: var(--warn);
  font-size: 0.85rem;
}
.error {
  color: var(--err);
}
</style>
