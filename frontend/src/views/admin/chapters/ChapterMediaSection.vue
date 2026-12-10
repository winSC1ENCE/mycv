<template>
  <section class="chapter-media" data-test="chapter-media">
    <h3 class="chapter-media__title">{{ $t("adminChapters.media.title") }}</h3>
    <p v-if="!chapterId" class="chapter-media__hint" data-test="media-save-first">
      {{ $t("adminChapters.media.saveFirst") }}
    </p>
    <template v-else>
      <div
        :class="['chapter-media__drop', { 'chapter-media__drop--over': dragging }]"
        data-test="media-drop"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <span>{{
          busy ? $t("adminChapters.media.uploading") : $t("adminChapters.media.drop")
        }}</span>
        <input
          ref="fileInput"
          class="chapter-media__file"
          type="file"
          multiple
          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
          data-test="media-input"
          @change="onPick"
        />
        <button type="button" class="btn" :disabled="busy" @click="fileInput?.click()">
          {{ $t("adminChapters.media.choose") }}
        </button>
      </div>
      <p v-if="error" class="form-error" role="alert" data-test="media-error">{{ error }}</p>
      <p v-if="!items.length" class="chapter-media__hint">{{ $t("adminChapters.media.empty") }}</p>
      <ul v-else class="chapter-media__list">
        <li v-for="(m, i) in items" :key="m.id" class="chapter-media__item" data-test="media-item">
          <button
            v-if="m.media.kind === 'image' && m.media.url"
            type="button"
            class="chapter-media__focal"
            data-test="media-focal"
            :title="$t('adminChapters.media.focalHint')"
            :aria-label="$t('adminChapters.media.focalHint')"
            @click="setFocal(m, $event)"
          >
            <img
              class="chapter-media__thumb"
              :style="{
                objectFit: m.media.effective_fit,
                objectPosition: `${m.media.focal_x * 100}% ${m.media.focal_y * 100}%`,
              }"
              :src="m.media.url"
              :alt="m.media.alt_text"
            />
            <span
              class="chapter-media__dot"
              aria-hidden="true"
              :style="{ left: `${m.media.focal_x * 100}%`, top: `${m.media.focal_y * 100}%` }"
            ></span>
          </button>
          <img
            v-else-if="m.media.preview_url"
            class="chapter-media__thumb"
            :src="m.media.preview_url"
            :alt="m.media.alt_text"
          />
          <span v-else class="chapter-media__thumb chapter-media__thumb--doc">
            {{ $t("adminChapters.media.document") }}
          </span>
          <div class="chapter-media__fields">
            <label>
              {{ $t("adminChapters.media.role") }}
              <select
                :value="m.role"
                data-test="media-role"
                @change="setRole(m, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="r in ROLES" :key="r" :value="r">
                  {{ $t("adminChapters.media.roles." + r) }}
                </option>
              </select>
            </label>
            <label v-if="m.media.kind === 'image'">
              {{ $t("adminChapters.media.fit") }}
              <select
                :value="m.media.fit"
                data-test="media-fit"
                @change="setFit(m, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="f in FITS" :key="f" :value="f">
                  {{ $t("adminChapters.media.fits." + f) }}
                </option>
              </select>
            </label>
            <label class="chapter-media__check">
              <input
                type="checkbox"
                :checked="m.requires_key"
                data-test="media-key"
                @change="setRequiresKey(m, ($event.target as HTMLInputElement).checked)"
              />
              {{ $t("adminChapters.media.requiresKey") }}
            </label>
            <label>
              {{ $t("adminChapters.media.altText") }}
              <input
                :value="m.media.alt_text"
                data-test="media-alt"
                @change="setAlt(m, ($event.target as HTMLInputElement).value)"
              />
            </label>
            <details
              v-if="m.media.kind === 'image'"
              class="chapter-media__credit"
              data-test="media-credit"
              @toggle="openCredit(m, ($event.target as HTMLDetailsElement).open)"
            >
              <summary>
                {{ $t("adminChapters.media.credit.title") }}:
                {{ $t("adminChapters.media.credit.licenses." + m.media.license) }}
              </summary>
              <form v-if="drafts[m.id]" @submit.prevent="saveCredit(m)">
                <label>
                  {{ $t("adminChapters.media.credit.license") }}
                  <select v-model="drafts[m.id]!.license" data-test="credit-license">
                    <option v-for="l in MEDIA_LICENSES" :key="l" :value="l">
                      {{ $t("adminChapters.media.credit.licenses." + l) }}
                    </option>
                  </select>
                </label>
                <template v-if="drafts[m.id]!.license !== 'own'">
                  <label>
                    {{ $t("adminChapters.media.credit.author") }}
                    <input
                      v-model="drafts[m.id]!.credit_author"
                      required
                      maxlength="200"
                      data-test="credit-author"
                    />
                  </label>
                  <label>
                    {{ $t("adminChapters.media.credit.source") }}
                    <input
                      v-model="drafts[m.id]!.credit_source_url"
                      type="url"
                      required
                      maxlength="500"
                      data-test="credit-source"
                    />
                  </label>
                  <template v-if="drafts[m.id]!.license === 'other'">
                    <label>
                      {{ $t("adminChapters.media.credit.licenseName") }}
                      <input
                        v-model="drafts[m.id]!.license_name"
                        required
                        maxlength="100"
                        data-test="credit-license-name"
                      />
                    </label>
                    <label>
                      {{ $t("adminChapters.media.credit.licenseUrl") }}
                      <input
                        v-model="drafts[m.id]!.license_url"
                        type="url"
                        required
                        maxlength="500"
                        data-test="credit-license-url"
                      />
                    </label>
                  </template>
                  <label class="chapter-media__check">
                    <input
                      v-model="drafts[m.id]!.credit_modified"
                      type="checkbox"
                      data-test="credit-modified"
                    />
                    {{ $t("adminChapters.media.credit.modified") }}
                  </label>
                </template>
                <button type="submit" class="btn" data-test="credit-save">
                  {{ $t("adminChapters.media.credit.save") }}
                </button>
              </form>
            </details>
          </div>
          <div class="chapter-media__actions">
            <button
              type="button"
              class="btn-icon"
              data-test="media-up"
              :disabled="i === 0"
              :aria-label="$t('adminChapters.media.up')"
              @click="move(i, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="btn-icon"
              data-test="media-down"
              :disabled="i === items.length - 1"
              :aria-label="$t('adminChapters.media.down')"
              @click="move(i, 1)"
            >
              ↓
            </button>
            <button
              type="button"
              class="btn-icon btn-icon--danger"
              data-test="media-remove"
              :aria-label="$t('adminChapters.media.remove')"
              @click="remove(m)"
            >
              ✕
            </button>
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  chapterMediaApi,
  MEDIA_LICENSES,
  type MediaCreditFields,
  type ChapterMediaFit,
  type ChapterMediaLink,
  type ChapterMediaRole,
} from "@/api/adminChapters";

const ROLES: ChapterMediaRole[] = ["cover", "attachment", "gallery"];
const FITS: ChapterMediaFit[] = ["auto", "cover", "contain"];

const props = defineProps<{ chapterId: number | null | undefined }>();
const { t } = useI18n();

const items = ref<ChapterMediaLink[]>([]);
const busy = ref(false);
const dragging = ref(false);
const error = ref("");
const fileInput = ref<HTMLInputElement | null>(null);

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

async function uploadFiles(files: File[]): Promise<void> {
  const id = props.chapterId;
  if (!id || !files.length) return;
  busy.value = true;
  await guarded(async () => {
    for (const file of files) await chapterMediaApi.upload(id, file);
    await load();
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

/** Editable copies of the credit fields, one per opened link (saved together, #153). */
const drafts = reactive<Record<number, MediaCreditFields>>({});

function openCredit(m: ChapterMediaLink, open: boolean): void {
  if (!open) return;
  const { license, credit_author, credit_source_url, license_name, license_url } = m.media;
  drafts[m.id] = {
    license,
    credit_author,
    credit_source_url,
    license_name,
    license_url,
    credit_modified: m.media.credit_modified,
  };
}

async function saveCredit(m: ChapterMediaLink): Promise<void> {
  const id = props.chapterId;
  const draft = drafts[m.id];
  if (!id || draft === undefined) return;
  await guarded(async () => {
    const updated = await chapterMediaApi.update(id, m.id, { ...draft });
    Object.assign(m.media, {
      license: updated.media.license,
      credit_author: updated.media.credit_author,
      credit_source_url: updated.media.credit_source_url,
      license_name: updated.media.license_name,
      license_url: updated.media.license_url,
      credit_modified: updated.media.credit_modified,
    });
  });
}

async function setAlt(m: ChapterMediaLink, altText: string): Promise<void> {
  const id = props.chapterId;
  if (!id) return;
  await guarded(async () => {
    const updated = await chapterMediaApi.update(id, m.id, { alt_text: altText });
    m.media.alt_text = updated.media.alt_text;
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

/** Click on the thumbnail sets the focal point (relative position, 0..1). */
async function setFocal(m: ChapterMediaLink, event: MouseEvent): Promise<void> {
  const id = props.chapterId;
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (!id || box.width === 0 || box.height === 0) return;
  const clamp = (v: number): number => Math.min(1, Math.max(0, Math.round(v * 100) / 100));
  const focal = {
    focal_x: clamp((event.clientX - box.left) / box.width),
    focal_y: clamp((event.clientY - box.top) / box.height),
  };
  await guarded(async () => {
    const updated = await chapterMediaApi.update(id, m.id, focal);
    m.media.focal_x = updated.media.focal_x;
    m.media.focal_y = updated.media.focal_y;
  });
}

/** Swap with the neighbour; all orders are rewritten as 0..n-1 (ties are common). */
async function move(index: number, delta: -1 | 1): Promise<void> {
  const id = props.chapterId;
  const target = index + delta;
  if (!id || target < 0 || target >= items.value.length) return;
  const next = [...items.value];
  [next[index], next[target]] = [next[target], next[index]];
  await guarded(async () => {
    for (const [order, link] of next.entries()) {
      if (link.order !== order) await chapterMediaApi.update(id, link.id, { order });
    }
    await load();
  });
}

async function remove(m: ChapterMediaLink): Promise<void> {
  const id = props.chapterId;
  if (!id || !confirm(t("adminChapters.media.confirmRemove"))) return;
  await guarded(async () => {
    await chapterMediaApi.remove(id, m.id);
    await load();
  });
}
</script>

<style scoped>
.chapter-media__title {
  font-size: 1.05rem;
  margin: var(--space-4) 0 var(--space-2);
}
.chapter-media__hint {
  color: var(--color-fg-muted);
}
.chapter-media__drop {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-3);
  border: 2px dashed var(--color-border);
  border-radius: 8px;
}
.chapter-media__drop--over {
  border-color: var(--color-accent, currentColor);
}
.chapter-media__file {
  display: none;
}
.chapter-media__list {
  list-style: none;
  padding: 0;
  margin: var(--space-3) 0 0;
  display: grid;
  gap: var(--space-2);
}
.chapter-media__item {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: var(--space-2);
}
.chapter-media__thumb {
  width: 64px;
  height: 64px;
  object-fit: cover;
  border-radius: 4px;
  flex: none;
}
.chapter-media__focal {
  position: relative;
  flex: none;
  width: 64px;
  height: 64px;
  padding: 0;
  border: 0;
  background: none;
  cursor: crosshair;
}
.chapter-media__dot {
  position: absolute;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border-radius: 50%;
  border: 2px solid #fff;
  background: var(--color-accent, #d33);
  box-shadow: 0 0 0 1px rgb(0 0 0 / 50%);
  pointer-events: none;
}
.chapter-media__thumb--doc {
  display: grid;
  place-items: center;
  font-size: 0.7rem;
  background: var(--color-surface);
}
.chapter-media__fields {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  flex: 1;
}
.chapter-media__fields > * {
  flex: 1 1 10rem;
}
.chapter-media__credit form {
  display: grid;
  gap: var(--space-1);
  margin-top: var(--space-1);
}
.chapter-media__check {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.chapter-media__actions {
  display: flex;
  gap: var(--space-1);
}
</style>
