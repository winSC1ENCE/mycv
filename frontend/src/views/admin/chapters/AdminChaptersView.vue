<template>
  <div class="admin-page">
    <div class="admin-page__header">
      <h1 class="admin-page__title">{{ $t("adminChapters.title") }}</h1>
      <button class="btn btn--primary" @click="openNew">+ {{ $t("adminChapters.add") }}</button>
    </div>

    <div class="chapter-filter">
      <label>
        {{ $t("adminChapters.filterKind") }}
        <select v-model="store.filter.kind" @change="store.load()">
          <option value="">{{ $t("adminChapters.all") }}</option>
          <option v-for="k in KINDS" :key="k" :value="k">
            {{ $t("adminChapters.kind." + k) }}
          </option>
        </select>
      </label>
      <label>
        {{ $t("adminChapters.filterVisibility") }}
        <select v-model="store.filter.visibility" @change="store.load()">
          <option value="">{{ $t("adminChapters.all") }}</option>
          <option v-for="v in VISIBILITIES" :key="v" :value="v">
            {{ $t("adminChapters.visibility." + v) }}
          </option>
        </select>
      </label>
    </div>

    <p v-if="store.loading" class="admin-page__status">{{ $t("common.loading") }}</p>
    <p v-else-if="store.error" class="admin-page__error">{{ store.error }}</p>
    <p v-else-if="!store.items.length" class="admin-page__status">
      {{ $t("adminChapters.empty") }}
    </p>

    <section v-for="group in groups" :key="group.kind" class="chapter-group">
      <h2 class="chapter-group__title">{{ $t("adminChapters.kind." + group.kind) }}</h2>
      <div v-for="c in group.items" :key="c.id" class="entity-row" data-test="chapter-row">
        <div class="entity-row__info">
          <strong>{{ c.title || c.title_de }}</strong>
          <span class="entity-row__sub">{{ subline(c) }}</span>
        </div>
        <span :class="['badge', 'badge--' + c.visibility]" data-test="visibility-badge">
          {{ $t("adminChapters.visibility." + c.visibility) }}
        </span>
        <div class="entity-row__actions">
          <button class="btn-icon" :aria-label="$t('adminChapters.edit')" @click="openEdit(c)">
            ✏
          </button>
          <button
            class="btn-icon btn-icon--danger"
            :aria-label="$t('adminChapters.delete')"
            @click="remove(c)"
          >
            ✕
          </button>
        </div>
      </div>
    </section>

    <div v-if="editing" class="form-panel">
      <div class="form-panel__inner">
        <h2 class="form-panel__title">
          {{ editing.id ? $t("adminChapters.edit") : $t("adminChapters.add") }}
        </h2>
        <ChapterForm
          v-model:draft="editing"
          :technologies="technologies"
          :server-errors="serverErrors"
          @submit="save"
          @cancel="close"
          @reload="reload"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { technologyApi } from "@/api/admin";
import {
  adminChapterApi,
  type AdminChapter,
  type ChapterKind,
  type FieldErrors,
} from "@/api/adminChapters";
import { useEscClose } from "@/composables/useEscClose";
import { registerChapterLocales } from "./registerLocales";
import ChapterForm from "./ChapterForm.vue";
import { KINDS, draftFromChapter, newDraft, type ChapterDraft } from "./chapterForm";
import { useAdminChaptersStore } from "./store";

const VISIBILITIES = ["public", "key", "private"];

const { t } = useI18n();
registerChapterLocales();

const store = useAdminChaptersStore();
const technologies = ref<Array<{ id: number; name: string }>>([]);
const editing = ref<ChapterDraft | null>(null);
const serverErrors = ref<FieldErrors | null>(null);

const groups = computed(() =>
  KINDS.map((kind) => ({ kind, items: store.items.filter((c) => c.kind === kind) })).filter(
    (g) => g.items.length > 0,
  ),
);

onMounted(async () => {
  await store.load();
  try {
    technologies.value = (await technologyApi.list()).results;
  } catch {
    technologies.value = [];
  }
});

useEscClose(
  close,
  computed(() => editing.value !== null),
);

function subline(c: AdminChapter): string {
  const range = `${c.start ?? "?"} - ${c.end ?? t("adminChapters.ongoing")}`;
  return c.organisation ? `${c.organisation}, ${range}` : range;
}

function openNew(): void {
  const kind: ChapterKind = (store.filter.kind || "work") as ChapterKind;
  serverErrors.value = null;
  editing.value = newDraft(kind);
}

/** Opens the form with the stored record (fetched fresh: the list may be minutes old). */
async function openEdit(c: AdminChapter): Promise<void> {
  serverErrors.value = null;
  let fresh = c;
  try {
    fresh = await adminChapterApi.retrieve(c.id);
  } catch {
    // keep the list copy; the version token still protects against overwriting
  }
  editing.value = draftFromChapter(fresh);
}

/** Show the stored record again (after a 409): the unsaved input is dropped on purpose. */
async function reload(): Promise<void> {
  const id = editing.value?.id;
  if (!id) return;
  try {
    const fresh = await adminChapterApi.retrieve(id);
    serverErrors.value = null;
    editing.value = draftFromChapter(fresh);
    await store.load();
  } catch {
    close(); // the chapter is gone
  }
}

function close(): void {
  editing.value = null;
}

async function save(): Promise<void> {
  if (!editing.value) return;
  serverErrors.value = await store.save(editing.value);
  if (!serverErrors.value) editing.value = null;
}

async function remove(c: AdminChapter): Promise<void> {
  if (!confirm(t("adminChapters.confirmDelete"))) return;
  await store.remove(c.id);
}
</script>

<style scoped src="../admin-shared.css"></style>
<style scoped>
.chapter-filter {
  display: flex;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
.chapter-group__title {
  font-size: 1.05rem;
  margin: var(--space-4) 0 var(--space-2);
}
.badge {
  font-size: 0.75rem;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--color-border);
}
.badge--key {
  background: var(--color-surface);
  font-weight: 600;
}
.badge--private {
  background: var(--color-fg-muted);
  color: var(--color-bg, #fff);
}
</style>
