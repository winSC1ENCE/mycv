<template>
  <AdminCard :title="t('adminChapters.media.title')" data-testid="chapter-media">
    <p v-if="!chapterId" class="muted-line" data-testid="media-save-first">
      {{ t("adminChapters.media.saveFirst") }}
    </p>
    <template v-else>
      <div
        :class="['drop', { over: dragging }]"
        data-testid="media-drop"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <span>{{ busy ? t("adminChapters.media.uploading") : t("adminChapters.media.drop") }}</span>
        <input
          ref="fileInput"
          class="sr-only"
          type="file"
          multiple
          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
          :aria-label="t('adminChapters.media.choose')"
          data-testid="media-input"
          @change="onPick"
        />
        <button type="button" class="btn" :disabled="busy" @click="fileInput?.click()">
          {{ t("adminChapters.media.choose") }}
        </button>
        <button type="button" class="btn ghost" data-testid="media-library" @click="toggleLibrary">
          {{ t("adminChapters.media.fromLibrary") }}
        </button>
      </div>
      <div v-if="libraryOpen" class="library" data-testid="media-library-list">
        <p v-if="!available.length" class="muted-line">
          {{ t("adminChapters.media.libraryEmpty") }}
        </p>
        <button
          v-for="a in available"
          :key="a.id"
          type="button"
          class="lib-item"
          data-testid="media-library-item"
          :aria-label="t('adminChapters.media.attach', { id: a.id })"
          @click="attach(a)"
        >
          <img v-if="a.kind !== 'document' && a.url" :src="a.url" alt="" />
          <span v-else>{{ t("adminChapters.media.document") }}</span>
        </button>
      </div>
      <p v-if="error" class="error" role="alert" data-testid="media-error">{{ error }}</p>
      <p v-if="!items.length" class="muted-line">{{ t("adminChapters.media.empty") }}</p>
      <SortableList v-else :items="items" class="list" @reorder="onReorder">
        <template #item="{ item: m, onHandleKeydown }">
          <div class="row media-row" data-testid="media-item">
            <button
              type="button"
              class="handle drag-handle"
              :aria-label="t('adminUi.dragHandle')"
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
            <div class="main media-main">
              <img
                v-if="m.media.kind === 'image' && m.media.url"
                class="thumb-img"
                :src="m.media.url"
                :alt="m.media.alt_text"
                :style="{ objectFit: m.media.effective_fit }"
              />
              <img
                v-else-if="m.media.preview_url"
                class="thumb-img"
                :src="m.media.preview_url"
                :alt="m.media.alt_text"
              />
              <span v-else class="thumb-img thumb-doc">{{
                t("adminChapters.media.document")
              }}</span>
              <div class="media-fields">
                <div class="field">
                  <label :for="`role-${m.id}`">{{ t("adminChapters.media.role") }}</label>
                  <select
                    :id="`role-${m.id}`"
                    :value="m.role"
                    data-testid="media-role"
                    @change="setRole(m, ($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="r in ROLES" :key="r" :value="r">
                      {{ t("adminChapters.media.roles." + r) }}
                    </option>
                  </select>
                </div>
                <div v-if="m.media.kind === 'image'" class="field">
                  <label :for="`fit-${m.id}`">{{ t("adminChapters.media.fit") }}</label>
                  <select
                    :id="`fit-${m.id}`"
                    :value="m.media.fit"
                    data-testid="media-fit"
                    @change="setFit(m, ($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="f in FITS" :key="f" :value="f">
                      {{ t("adminChapters.media.fits." + f) }}
                    </option>
                  </select>
                </div>
                <SwitchToggle
                  :model-value="m.requires_key"
                  :label="t('adminChapters.media.requiresKey')"
                  @update:model-value="setRequiresKey(m, $event)"
                />
                <RouterLink
                  class="lib-link"
                  data-testid="media-edit-link"
                  :to="{ path: '/admin/medien', query: { id: String(m.media.id) } }"
                >
                  {{ t("adminChapters.media.editInLibrary") }}
                </RouterLink>
              </div>
            </div>
            <div class="acts">
              <button
                type="button"
                class="btn ghost del"
                data-testid="media-remove"
                :aria-label="t('adminChapters.media.remove')"
                @click="remove(m)"
              >
                &times;
              </button>
            </div>
          </div>
        </template>
      </SortableList>
    </template>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import SortableList from "@/components/admin/SortableList.vue";
import {
  chapterMediaApi,
  linkMedia,
  listLibrary,
  type ChapterMediaLink,
  type ChapterMediaRole,
  type LibraryAsset,
} from "@/api/admin/chapters";
import type { ChapterMediaFit } from "@/api/adminChapters";
import { useUndoToast } from "@/composables/useUndoToast";

const ROLES: ChapterMediaRole[] = ["cover", "attachment", "gallery"];
const FITS: ChapterMediaFit[] = ["auto", "cover", "contain"];

const props = defineProps<{ chapterId: number | null | undefined }>();
const emit = defineEmits<{ change: [] }>();
const { t } = useI18n();
const undoToast = useUndoToast();

const items = ref<ChapterMediaLink[]>([]);
const busy = ref(false);
const dragging = ref(false);
const error = ref("");
const fileInput = ref<HTMLInputElement | null>(null);
const libraryOpen = ref(false);
const library = ref<LibraryAsset[]>([]);

const available = computed(() => {
  const used = new Set(items.value.map((m) => m.media.id));
  return library.value.filter((a) => !used.has(a.id));
});

/** Run an API action; show a generic error and reload the list on failure. */
async function guarded(action: () => Promise<void>): Promise<void> {
  error.value = "";
  try {
    await action();
  } catch {
    error.value = t("adminChapters.media.error");
    await load();
  }
}

async function load(): Promise<void> {
  if (!props.chapterId) {
    items.value = [];
    return;
  }
  try {
    items.value = await chapterMediaApi.list(props.chapterId);
  } catch {
    error.value = t("adminChapters.media.error");
  }
}

onMounted(load);
watch(() => props.chapterId, load);

async function toggleLibrary(): Promise<void> {
  libraryOpen.value = !libraryOpen.value;
  if (!libraryOpen.value) return;
  try {
    library.value = await listLibrary();
  } catch {
    error.value = t("adminChapters.media.error");
  }
}

async function attach(asset: LibraryAsset): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  await guarded(async () => {
    await linkMedia(id, { media_id: asset.id });
    await load();
    emit("change");
  });
}

async function uploadFiles(files: File[]): Promise<void> {
  const id = props.chapterId;
  if (!id || !files.length) return;
  busy.value = true;
  await guarded(async () => {
    for (const file of files) await chapterMediaApi.upload(id, file);
    await load();
    emit("change");
  });
  busy.value = false;
}

function onPick(event: Event): void {
  const input = event.target as HTMLInputElement;
  void uploadFiles(Array.from(input.files ?? []));
  input.value = "";
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  void uploadFiles(Array.from(event.dataTransfer?.files ?? []));
}

async function setRole(m: ChapterMediaLink, role: string): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  // A new cover turns the old one into gallery on the server: reload.
  await guarded(async () => {
    await chapterMediaApi.update(id, m.id, { role: role as ChapterMediaRole });
    await load();
  });
}

async function setRequiresKey(m: ChapterMediaLink, requiresKey: boolean): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  await guarded(async () => {
    const updated = await chapterMediaApi.update(id, m.id, { requires_key: requiresKey });
    m.requires_key = updated.requires_key;
  });
}

async function setFit(m: ChapterMediaLink, fit: string): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  await guarded(async () => {
    const updated = await chapterMediaApi.update(id, m.id, { fit: fit as ChapterMediaFit });
    m.media.fit = updated.media.fit;
    m.media.effective_fit = updated.media.effective_fit;
  });
}

/** Drag or keyboard reorder: all orders are rewritten as 0..n-1 (ties are common). */
async function onReorder(ids: number[]): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  const byId = new Map(items.value.map((m) => [m.id, m]));
  const next = ids.map((x) => byId.get(x)).filter((m): m is ChapterMediaLink => m !== undefined);
  items.value = next;
  await guarded(async () => {
    for (const [order, link] of next.entries()) {
      if (link.order !== order) {
        await chapterMediaApi.update(id, link.id, { order });
        link.order = order;
      }
    }
  });
}

async function remove(m: ChapterMediaLink): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  await guarded(async () => {
    await chapterMediaApi.remove(id, m.id);
    await load();
    emit("change");
    undoToast.show(t("adminChapters.media.removed"), async () => {
      await linkMedia(id, {
        media_id: m.media.id,
        role: m.role,
        requires_key: m.requires_key,
        order: m.order,
      });
      await load();
      emit("change");
    });
  });
}
</script>

<style scoped>
.muted-line {
  color: var(--muted);
  margin: 0 0 12px;
}
.drop {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding: 12px;
  border: 2px dashed var(--line);
  border-radius: 16px;
  margin-bottom: 14px;
}
.drop.over {
  border-color: var(--accent);
}
.library {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.lib-item {
  width: 72px;
  height: 72px;
  min-width: 44px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  background: var(--surface);
  font-size: 0.7rem;
}
.lib-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.media-row {
  grid-template-columns: 44px minmax(0, 1fr) auto;
}
.media-main {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.thumb-img {
  width: 72px;
  height: 72px;
  object-fit: cover;
  border-radius: 12px;
  flex: none;
}
.thumb-doc {
  display: grid;
  place-items: center;
  font-size: 0.7rem;
  background: var(--accent-soft);
}
.media-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 14px;
  align-items: flex-end;
  flex: 1;
  min-width: 0;
}
.media-fields .field {
  min-width: 9rem;
  flex: 1 1 9rem;
}
.lib-link {
  color: var(--accent-text);
  font-weight: 700;
  font-size: 0.88rem;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
}
@media (max-width: 720px) {
  .media-main {
    flex-direction: column;
  }
}
</style>
