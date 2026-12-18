<template>
  <AdminPage :title="t('adminMedia.title')" :kicker="t('adminMedia.kicker')">
    <template #actions>
      <FileUpload accept="image/*,application/pdf" class="upload" @uploaded="onUploaded" />
    </template>

    <div class="toolbar">
      <SegControl v-model="kind" :options="kindOptions" :aria-label="t('adminMedia.filterKind')" />
      <ChipToggle
        v-model="unusedOnly"
        :label="t('adminMedia.unused')"
        data-testid="filter-unused"
      />
      <label class="search">
        <span class="sr-only">{{ t("adminMedia.search") }}</span>
        <input
          v-model="query"
          type="search"
          :placeholder="t('adminMedia.search')"
          data-testid="media-search"
        />
      </label>
    </div>

    <p v-if="loadError" class="err" role="alert">
      {{ loadError }}
      <button type="button" class="btn" @click="load">{{ t("adminMedia.retry") }}</button>
    </p>
    <p v-else-if="loading" class="hint" aria-live="polite">{{ t("adminMedia.loading") }}</p>

    <div class="layout" :class="{ 'with-detail': selected }">
      <div class="lib">
        <p v-if="!loading && !loadError" class="hint" data-testid="media-count">
          {{ t("adminMedia.count", { n: visible.length, total: items.length }) }}
        </p>
        <ul v-if="visible.length" class="mgrid" data-testid="media-grid">
          <li v-for="m in visible" :key="m.id">
            <button
              type="button"
              class="mcard"
              :class="{ sel: m.id === selectedId }"
              :aria-pressed="m.id === selectedId"
              :aria-label="cardLabel(m)"
              data-testid="media-card"
              @click="select(m.id)"
            >
              <span class="thumb">
                <img
                  v-if="m.kind === 'image' && m.url"
                  :src="m.url"
                  alt=""
                  loading="lazy"
                  :style="{ objectPosition: focalPosition(m.focal_x, m.focal_y) }"
                />
                <span v-else class="doc" aria-hidden="true">{{
                  m.kind === "video" ? "VID" : "PDF"
                }}</span>
              </span>
              <span class="badges">
                <span v-if="m.usage.length === 0" class="badge warn">{{
                  t("adminMedia.unusedBadge")
                }}</span>
                <span v-if="m.is_published === false" class="badge muted">{{
                  t("adminMedia.hidden")
                }}</span>
                <span v-if="m.kind === 'image' && !m.alt_text" class="badge muted">{{
                  t("adminMedia.noAlt")
                }}</span>
              </span>
            </button>
          </li>
        </ul>
        <p v-else-if="!loading && !loadError" class="empty" data-testid="media-empty">
          {{ items.length ? t("adminMedia.noMatch") : t("adminMedia.empty") }}
        </p>
      </div>

      <AdminCard v-if="selected" class="side">
        <MediaDetail
          :key="selected.id"
          :item="selected"
          @close="select(null)"
          @patched="onPatched"
          @deleted="onDeleted"
          @reload="reloadSelected"
        />
      </AdminCard>
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import FileUpload from "@/components/admin/FileUpload.vue";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  getMedia,
  listMedia,
  restoreMedia,
  type MediaItem,
  type MediaKind,
  type MediaPatch,
} from "@/api/admin/media";
import type { MediaAsset } from "@/api/types";
import MediaDetail from "./MediaDetail.vue";
import { focalPosition } from "./mediaRules";
import { registerLocales } from "./registerLocales";

const { t } = useI18n();
registerLocales();
const route = useRoute();
const router = useRouter();
const undoToast = useUndoToast();

const items = ref<MediaItem[]>([]);
const loading = ref(true);
const loadError = ref("");
const kind = ref<MediaKind | "all">("all");
const unusedOnly = ref(false);
const query = ref("");

const kindOptions = computed(() =>
  (["all", "image", "document", "video"] as const).map((v) => ({
    value: v,
    label: t(`adminMedia.kind.${v}`),
  })),
);

const selectedId = computed<number | null>(() => {
  const raw = Array.isArray(route.query.id) ? route.query.id[0] : route.query.id;
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : null;
});
const selected = computed(() => items.value.find((m) => m.id === selectedId.value) ?? null);

function haystack(m: MediaItem): string {
  return [m.alt_text, m.credit_author, m.license_name, String(m.id), ...m.usage.map((u) => u.label)]
    .join(" ")
    .toLowerCase();
}

const visible = computed(() => {
  const q = query.value.trim().toLowerCase();
  return items.value.filter(
    (m) =>
      (kind.value === "all" || m.kind === kind.value) &&
      (!unusedOnly.value || m.usage.length === 0) &&
      (!q || haystack(m).includes(q)),
  );
});

function cardLabel(m: MediaItem): string {
  return m.alt_text || t("adminMedia.fileN", { id: m.id });
}

function select(id: number | null): void {
  const rest = { ...route.query };
  delete rest.id;
  void router.replace({ query: id === null ? rest : { ...rest, id: String(id) } });
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  try {
    items.value = await listMedia();
  } catch {
    loadError.value = t("adminMedia.loadFailed");
  } finally {
    loading.value = false;
  }
}

/** Deep link to an id that is not in the list: fetch it, else drop the parameter. */
async function ensureSelected(): Promise<void> {
  const id = selectedId.value;
  if (id === null || loading.value || selected.value) return;
  try {
    items.value = [await getMedia(id), ...items.value];
  } catch {
    undoToast.notify(t("adminMedia.notFound"));
    select(null);
  }
}

async function reloadSelected(): Promise<void> {
  await load();
}

async function onUploaded(asset: MediaAsset): Promise<void> {
  try {
    items.value = [await getMedia(asset.id), ...items.value.filter((m) => m.id !== asset.id)];
    select(asset.id);
  } catch {
    await load();
  }
}

function onPatched(id: number, patch: MediaPatch): void {
  items.value = items.value.map((m) => (m.id === id ? { ...m, ...patch } : m));
}

function onDeleted(item: MediaItem, file?: Blob): void {
  items.value = items.value.filter((m) => m.id !== item.id);
  select(null);
  undoToast.show(t("adminMedia.deleted"), async () => {
    const created = await restoreMedia(item, file);
    items.value = [await getMedia(created.id), ...items.value];
    select(created.id);
  });
}

onMounted(load);
watch([selectedId, loading], () => void ensureSelected());
</script>

<style scoped>
.toolbar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 14px;
}
.hint {
  font-size: 0.85rem;
  color: var(--muted);
}
.err {
  color: var(--err);
}
.layout {
  display: grid;
  gap: 16px;
  align-items: start;
}
@media (min-width: 960px) {
  .layout.with-detail {
    grid-template-columns: minmax(0, 1fr) minmax(360px, 440px);
  }
  .side {
    position: sticky;
    top: 12px;
  }
}
.mgrid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
}
.mcard {
  position: relative;
  display: block;
  width: 100%;
  min-height: 44px;
  padding: 0;
  border-radius: 14px;
  border: 2px solid var(--line);
  background: var(--surface);
  color: inherit;
  cursor: pointer;
  overflow: hidden;
  text-align: left;
}
.mcard.sel {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft, transparent);
}
.mcard:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}
.thumb {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  background: var(--bg);
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.doc {
  font-weight: 800;
  letter-spacing: 0.1em;
  color: var(--muted);
}
.badges {
  position: absolute;
  left: 6px;
  bottom: 6px;
  right: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.upload {
  min-width: 0;
}
</style>
