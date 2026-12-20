<template>
  <AdminPage :title="t('adminAudio.title')" :kicker="t('adminAudio.kicker')">
    <p v-if="loading" role="status">{{ t("adminAudio.loading") }}</p>
    <div v-else-if="loadFailed || !settings" class="empty" role="alert">
      <p>{{ t("adminAudio.loadFailed") }}</p>
      <button class="btn" type="button" @click="load">{{ t("adminAudio.retry") }}</button>
    </div>
    <div v-else class="audio-page">
      <div class="tabs" role="tablist" :aria-label="t('adminAudio.tabs.label')">
        <button
          v-for="tab in tabs"
          :id="`audio-tab-${tab.key}`"
          :key="tab.key"
          type="button"
          role="tab"
          class="tab"
          :aria-selected="activeTab === tab.key"
          :aria-controls="`audio-panel-${tab.key}`"
          :tabindex="activeTab === tab.key ? 0 : -1"
          :data-testid="`audio-tab-${tab.key}`"
          @click="activeTab = tab.key"
          @keydown="onTabKey"
        >
          {{ tab.label }}
          <span v-if="tab.badge" class="tab__badge">{{ tab.badge }}</span>
        </button>
      </div>

      <div
        v-show="activeTab === 'overview'"
        id="audio-panel-overview"
        class="panel"
        role="tabpanel"
        aria-labelledby="audio-tab-overview"
      >
        <AudioSettingsCard
          :key="`settings-${generation}`"
          :settings="settings"
          @saved="onSettingsSaved"
          @reload="load"
        />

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
          <p v-else-if="repetitionCount === 0" class="muted" data-testid="audio-repetitions-none">
            {{ t("adminAudio.repetitions.noneAll") }}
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
      </div>

      <div
        v-if="activeTab === 'show' || activeTab === 'timetravel'"
        class="toolbar"
        data-testid="audio-toolbar"
      >
        <SegControl
          v-model="filter"
          :options="filterOptions"
          mini
          :aria-label="t('adminAudio.filter.label')"
        />
        <p class="hint-line" data-testid="audio-tags-hint">{{ t("adminAudio.speech.tagsHint") }}</p>
      </div>

      <div
        v-show="activeTab === 'show'"
        id="audio-panel-show"
        class="panel"
        role="tabpanel"
        aria-labelledby="audio-tab-show"
      >
        <AdminCard :title="t('adminAudio.show.title')" data-testid="audio-show">
          <p class="hint-line">{{ t("adminAudio.show.hint") }}</p>
          <SpeechRow
            v-for="row in visible(stationRows)"
            :key="row.testid"
            :label="row.label"
            :texts="row.pair"
            :langs="settings.radio_audio_langs"
            :testid="row.testid"
          >
            <SpeechTextPair
              :key="`${row.testid}-${generation}`"
              :kind="row.kind"
              :speech-key="row.key"
              :label="row.label"
              :texts="row.pair"
              :warnings="warnings"
              :langs="settings.radio_audio_langs"
              :name-of="nameOf"
              :testid="row.testid"
              :tags-hint="false"
              @saved="onTextSaved"
              @reload="load"
            />
          </SpeechRow>
          <p v-if="visible(stationRows).length === 0" class="muted">
            {{ t("adminAudio.filter.empty") }}
          </p>
        </AdminCard>
      </div>

      <div
        v-show="activeTab === 'timetravel'"
        id="audio-panel-timetravel"
        class="panel"
        role="tabpanel"
        aria-labelledby="audio-tab-timetravel"
      >
        <AdminCard
          v-for="group in timeGroups"
          :key="group.key"
          :title="group.title"
          :data-testid="`audio-group-${group.key}`"
        >
          <p v-if="group.hint" class="hint-line">{{ group.hint }}</p>
          <SpeechRow
            v-for="row in visible(group.rows)"
            :key="row.testid"
            :label="row.label"
            :meta="row.meta"
            :texts="row.pair"
            :langs="settings.radio_audio_langs"
            :testid="row.testid"
          >
            <SpeechTextPair
              :key="`${row.testid}-${generation}`"
              :kind="row.kind"
              :speech-key="row.key"
              :chapter="row.chapter"
              :label="row.label"
              :texts="row.pair"
              :warnings="warnings"
              :langs="settings.radio_audio_langs"
              :name-of="nameOf"
              :testid="row.testid"
              :tags-hint="false"
              @saved="onTextSaved"
              @reload="load"
            />
          </SpeechRow>
          <p v-if="visible(group.rows).length === 0" class="muted">
            {{ t("adminAudio.filter.empty") }}
          </p>
        </AdminCard>
      </div>

      <div
        v-show="activeTab === 'generate'"
        id="audio-panel-generate"
        class="panel"
        role="tabpanel"
        aria-labelledby="audio-tab-generate"
      >
        <AudioApproveDraftsCard @approved="refreshAll" />
        <AudioGenerateCard :label-of="labelOf" @generated="refreshAll" />
      </div>

      <div
        v-show="activeTab === 'clips'"
        id="audio-panel-clips"
        class="panel"
        role="tabpanel"
        aria-labelledby="audio-tab-clips"
      >
        <AudioClipsCard :clips="clips" :label-of="labelOf" @changed="refreshAll" />
      </div>
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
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
import { adminChapterApi, type AdminChapter, type ChapterKind } from "@/api/adminChapters";
import AudioClipsCard from "./AudioClipsCard.vue";
import AudioApproveDraftsCard from "./AudioApproveDraftsCard.vue";
import AudioGenerateCard from "./AudioGenerateCard.vue";
import AudioSettingsCard from "./AudioSettingsCard.vue";
import SpeechRow from "./SpeechRow.vue";
import SpeechTextPair from "./SpeechTextPair.vue";
import {
  chapterRows,
  matchesFilter,
  pairsBySlot,
  parseLabel,
  slotOf,
  warningsById,
  type SpeechFilter,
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
// ------------------------------------------------------------------ tabs and lists

type TabKey = "overview" | "show" | "timetravel" | "generate" | "clips";
const TAB_KEYS: TabKey[] = ["overview", "show", "timetravel", "generate", "clips"];
const CHAPTER_KINDS: ChapterKind[] = ["work", "education", "hobby", "project", "milestone"];

const activeTab = ref<TabKey>("overview");
const filter = ref<SpeechFilter>("all");

interface Row {
  kind: SpeechKind;
  key: string;
  chapter: number | null;
  label: string;
  meta: string;
  pair: SpeechPair;
  testid: string;
}

const activeLangs = computed<AudioLang[]>(
  () => settings.value?.radio_audio_langs ?? [...AUDIO_LANGS],
);

function visible(rows: Row[]): Row[] {
  return rows.filter((r) => matchesFilter(r.pair, filter.value, activeLangs.value));
}

function slotRow(kind: SpeechKind, key: string, label: string): Row {
  return {
    kind,
    key,
    chapter: null,
    label,
    meta: "",
    pair: pairOf(kind, key),
    testid: `speech-${kind}-${key}`,
  };
}

const stationRows = computed<Row[]>(() =>
  STATION_KEYS.map((key) => slotRow("station", key, t(`adminAudio.stations.${key}`))),
);

const introRows = computed<Row[]>(() => [
  ...INTRO_KEYS.map((key) =>
    slotRow("intro", key, t("adminAudio.labels.intro", { name: t(`adminAudio.intros.${key}`) })),
  ),
  slotRow("outro", "all", t("adminAudio.labels.outro")),
]);

function years(chapter: AdminChapter): string {
  const from = chapter.start?.slice(0, 4) ?? "";
  const to = chapter.end?.slice(0, 4) ?? "";
  if (!from) return to;
  if (!chapter.end)
    return chapter.kind === "milestone" ? from : t("adminAudio.timetravel.since", { year: from });
  return from === to ? from : `${from}-${to}`;
}

/** Chapter rows of one kind in podcast order (by start); private chapters only with a text. */
function chapterRowsOf(kind: ChapterKind): Row[] {
  return chapters.value
    .filter((c) => c.kind === kind)
    .map((c) => ({ c, pair: pairs.value.get(slotOf("chapter", "", c.id)) ?? {} }))
    .filter(({ c, pair }) => c.visibility !== "private" || Object.keys(pair).length > 0)
    .sort((a, b) => (a.c.start ?? "").localeCompare(b.c.start ?? "") || a.c.order - b.c.order)
    .map(({ c, pair }) => ({
      kind: "chapter" as const,
      key: "",
      chapter: c.id,
      label: chapterName(c.id),
      meta: years(c),
      pair,
      testid: `speech-chapter-${c.id}`,
    }));
}

const timeGroups = computed(() => [
  {
    key: "intro",
    title: t("adminAudio.introOutro.title"),
    hint: t("adminAudio.introOutro.hint"),
    rows: introRows.value,
  },
  ...CHAPTER_KINDS.map((kind) => ({
    key: kind,
    title: t(`adminAudio.timetravel.kinds.${kind}`),
    hint: "",
    rows: chapterRowsOf(kind),
  })),
]);

/** Slots that still need work (filter `open`), shown as tab badges. */
function openCount(rows: Row[]): number {
  return rows.filter((r) => matchesFilter(r.pair, "open", activeLangs.value)).length;
}

const repetitionCount = computed(() => repetitions.value?.results.length ?? 0);

const tabs = computed(() =>
  TAB_KEYS.map((key) => {
    let badge = 0;
    if (key === "show") badge = openCount(stationRows.value);
    if (key === "timetravel") badge = timeGroups.value.reduce((n, g) => n + openCount(g.rows), 0);
    if (key === "overview") badge = repetitionCount.value;
    if (key === "clips") badge = summary.value?.orphan_clips ?? 0;
    return { key, label: t(`adminAudio.tabs.${key}`), badge };
  }),
);

const filterOptions = computed(() =>
  (["all", "open", "noAudio"] as const).map((value) => ({
    value,
    label: t(`adminAudio.filter.${value}`),
  })),
);

/** Arrow keys, Home and End move between tabs (WAI-ARIA tabs pattern). */
function onTabKey(event: KeyboardEvent): void {
  const i = TAB_KEYS.indexOf(activeTab.value);
  const next: Record<string, number> = {
    ArrowRight: (i + 1) % TAB_KEYS.length,
    ArrowLeft: (i - 1 + TAB_KEYS.length) % TAB_KEYS.length,
    Home: 0,
    End: TAB_KEYS.length - 1,
  };
  if (!(event.key in next)) return;
  event.preventDefault();
  activeTab.value = TAB_KEYS[next[event.key]];
  document.getElementById(`audio-tab-${activeTab.value}`)?.focus();
}
</script>

<style scoped>
.audio-page,
.panel {
  display: grid;
  gap: 16px;
}
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  border-bottom: 1px solid var(--line);
}
.tab {
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: none;
  color: var(--muted);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.tab[aria-selected="true"] {
  color: var(--ink);
  border-bottom-color: var(--accent);
}
.tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.tab__badge {
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 0.75rem;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}
.toolbar .hint-line {
  margin: 0;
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
