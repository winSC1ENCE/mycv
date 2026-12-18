<template>
  <AdminPage :title="t('adminChapters.title')" :kicker="t('adminChapters.kicker')">
    <template #actions>
      <RouterLink
        class="btn pri"
        data-testid="chapter-add"
        :to="{ name: 'admin-chapter', params: { id: 'neu' } }"
      >
        {{ t("adminChapters.add") }}
      </RouterLink>
    </template>

    <label class="search">
      <span class="sr-only">{{ t("adminChapters.search") }}</span>
      <input
        v-model="query"
        type="search"
        data-testid="chapter-search"
        :placeholder="t('adminChapters.searchPlaceholder')"
      />
    </label>
    <div class="chips filters" role="group" :aria-label="t('adminChapters.filterLane')">
      <ChipToggle
        :model-value="lane === ''"
        :label="t('adminChapters.all')"
        @update:model-value="lane = ''"
      />
      <ChipToggle
        v-for="k in KINDS"
        :key="k"
        :model-value="lane === k"
        :label="t('adminChapters.kind.' + k)"
        :color="`var(--c-${kindToLane(k)})`"
        :data-testid="`filter-${k}`"
        @update:model-value="lane = lane === k ? '' : k"
      />
      <ChipToggle
        v-model="onlyCert"
        :label="t('adminChapters.withCert')"
        data-testid="filter-cert"
      />
    </div>

    <p v-if="loading" class="muted-line">{{ t("adminChapters.loading") }}</p>
    <p v-else-if="error" class="error" role="alert">{{ error }}</p>
    <div v-else-if="!rows.length" class="empty" data-testid="chapter-empty">
      {{ t("adminChapters.empty") }}
    </div>
    <SortableList
      v-else
      :items="rows"
      class="list"
      :disabled="filtered"
      data-testid="chapter-list"
      @reorder="onReorder"
    >
      <template #item="{ item: c, onHandleKeydown }">
        <div
          class="row"
          data-testid="chapter-row"
          :style="{ '--lane': `var(--c-${kindToLane(c.kind)})` }"
        >
          <button
            type="button"
            class="handle drag-handle"
            :disabled="filtered"
            :aria-label="`${chapterTitle(c) || t('adminChapters.untitled')} - ${t('adminUi.dragHandle')}`"
            @keydown="onHandleKeydown"
          >
            <svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="9" cy="6" r="1.6" />
              <circle cx="15" cy="6" r="1.6" />
              <circle cx="9" cy="12" r="1.6" />
              <circle cx="15" cy="12" r="1.6" />
              <circle cx="9" cy="18" r="1.6" />
              <circle cx="15" cy="18" r="1.6" />
            </svg>
          </button>
          <RouterLink
            class="main"
            :to="{ name: 'admin-chapter', params: { id: c.id } }"
            data-testid="chapter-link"
          >
            <b>{{ chapterTitle(c) || t("adminChapters.untitled") }}</b>
            <span class="meta">
              <template v-if="c.organisation">{{ c.organisation }} · </template>{{ period(c) }}
              <span class="badge muted">{{ t("adminChapters.kind." + c.kind) }}</span>
              <span
                v-if="c.visibility !== 'public'"
                class="badge muted"
                data-testid="visibility-badge"
              >
                {{ t("adminChapters.visibility." + c.visibility) }}
              </span>
              <span v-if="missingEn(c)" class="badge warn">{{
                t("adminUi.missingLang", { lang: "EN" })
              }}</span>
              <span v-if="missingDe(c)" class="badge warn">{{
                t("adminUi.missingLang", { lang: "DE" })
              }}</span>
              <span v-if="c.show_in_pdf" class="badge">PDF</span>
              <span v-if="certsOf(c).length" class="badge" data-testid="badge-certs">{{
                t("adminChapters.badge.certs", { n: certsOf(c).length }, certsOf(c).length)
              }}</span>
              <span v-if="certsOf(c).some((x) => !x.has_file)" class="badge warn">{{
                t("adminChapters.badge.fileMissing")
              }}</span>
            </span>
          </RouterLink>
          <div class="acts">
            <button
              type="button"
              class="btn ghost"
              data-testid="chapter-duplicate"
              :aria-label="t('adminChapters.duplicate')"
              :title="t('adminChapters.duplicate')"
              @click="duplicate(c)"
            >
              <svg
                class="icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <rect x="8" y="8" width="12" height="12" rx="2" />
                <path d="M4 16V6a2 2 0 0 1 2-2h10" />
              </svg>
            </button>
          </div>
        </div>
      </template>
    </SortableList>
    <p class="note">{{ t("adminChapters.sortHint") }}</p>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import { kindToLane } from "@/components/admin/ui/LaneDot.vue";
import SortableList from "@/components/admin/SortableList.vue";
import {
  adminChapterApi,
  listChapters,
  saveChapterOrder,
  type AdminChapter,
  type ChapterKind,
} from "@/api/admin/chapters";
import { extractApiError } from "@/api/errors";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import { chaptersVersion } from "./chapterEvents";
import {
  KINDS,
  chapterTitle,
  draftToPayload,
  draftFromChapter,
  formatDate,
  missingDe,
  missingEn,
} from "./chapterForm";
import { registerChapterLocales } from "./registerLocales";

registerChapterLocales();
const { t } = useI18n();
const router = useRouter();
const undoToast = useUndoToast();

const items = ref<AdminChapter[]>([]);
const loading = ref(true);
const error = ref("");
const query = ref("");
const lane = ref<ChapterKind | "">("");
const onlyCert = ref(false);

const filtered = computed(() => query.value.trim() !== "" || lane.value !== "" || onlyCert.value);

const certsOf = (c: AdminChapter) => c.certificates ?? [];

const rows = computed(() => {
  const q = query.value.trim().toLowerCase();
  return items.value.filter(
    (c) =>
      (!lane.value || c.kind === lane.value) &&
      (!onlyCert.value || certsOf(c).length > 0) &&
      (!q || [c.title, c.title_de, c.organisation].join(" ").toLowerCase().includes(q)),
  );
});

function period(c: AdminChapter): string {
  if (!c.start) return t("adminChapters.noDate");
  const from = formatDate(c.start, c.start_precision);
  if (c.kind === "milestone") return from;
  return `${from} - ${c.end ? formatDate(c.end, c.end_precision) : t("adminChapters.today")}`;
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    items.value = await listChapters();
    savedOrder = new Map(items.value.map((c) => [c.id, c.order]));
  } catch (err) {
    error.value = extractApiError(err, t("adminChapters.loadError"));
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(chaptersVersion, load);

/** Orders as stored on the server (the diff for the saver; local orders change at once). */
let savedOrder = new Map<number, number>();

const orderSave = useAutosave<number[]>(
  async (ids) => {
    const stored = [...savedOrder].map(([id, order]) => ({ id, order }));
    await saveChapterOrder(stored, ids);
    savedOrder = new Map(ids.map((id, order) => [id, order]));
  },
  { onReload: load },
);

function onReorder(ids: number[]): void {
  const byId = new Map(items.value.map((c) => [c.id, c]));
  const next = ids.map((id) => byId.get(id)).filter((c): c is AdminChapter => c !== undefined);
  next.forEach((c, i) => {
    c.order = i;
  });
  items.value = next;
  orderSave.schedule(ids);
}

async function duplicate(src: AdminChapter): Promise<void> {
  const draft = draftFromChapter(src);
  const payload = draftToPayload(draft);
  try {
    const copy = await adminChapterApi.create({
      ...payload,
      title: src.title ? `${src.title} (copy)` : src.title_de ? `${src.title_de} (Kopie)` : "",
      title_de: src.title_de ? `${src.title_de} (Kopie)` : "",
      visibility: "private",
      order: src.order + 1,
    });
    undoToast.notify(t("adminChapters.duplicated"));
    await router.push({ name: "admin-chapter", params: { id: copy.id } });
  } catch (err) {
    error.value = extractApiError(err, t("adminChapters.saveError"));
  }
}
</script>

<style scoped>
.filters {
  margin: 12px 0 16px;
}
.muted-line {
  color: var(--muted);
}
.note {
  color: var(--muted);
  font-size: 0.82rem;
  margin-top: 14px;
}
.main {
  text-decoration: none;
}
</style>
