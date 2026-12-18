<template>
  <section class="detail" :aria-label="t('adminMedia.detail')" data-testid="media-detail">
    <header class="d-head">
      <h2>{{ t("adminMedia.detail") }}</h2>
      <button type="button" class="btn ghost" data-testid="media-close" @click="emit('close')">
        {{ t("adminMedia.close") }}
      </button>
    </header>

    <div class="d-top">
      <FocalPicker
        v-if="isImage"
        :src="item.url"
        :x="form.focal_x"
        :y="form.focal_y"
        @change="setFocal"
      />
      <div v-else class="doc-prev">
        <a v-if="item.url" :href="item.url" target="_blank" rel="noopener">{{
          t("adminMedia.openFile")
        }}</a>
      </div>
      <MediaTilePreview :item="preview" />
    </div>

    <div class="field">
      <label for="media-alt">{{ t("adminMedia.alt") }}</label>
      <input id="media-alt" v-model="form.alt_text" type="text" data-testid="media-alt" />
      <span class="hint">{{ t("adminMedia.altHint") }}</span>
    </div>

    <div v-if="isImage" class="field">
      <span class="lbl">{{ t("adminMedia.fitLabel") }}</span>
      <SegControl v-model="form.fit" :options="fitOptions" :aria-label="t('adminMedia.fitLabel')" />
    </div>

    <SwitchToggle v-model="form.is_published" :label="t('adminMedia.published')" />

    <h3>{{ t("adminMedia.credit") }}</h3>
    <div class="field">
      <label for="media-license">{{ t("adminMedia.license") }}</label>
      <select id="media-license" v-model="form.license" data-testid="media-license">
        <option v-for="l in LICENSE_VALUES" :key="l" :value="l">
          {{ t(`adminMedia.licenses.${l}`) }}
        </option>
      </select>
    </div>
    <template v-if="form.license !== 'own'">
      <div class="field" :class="{ invalid: errors.credit_author }">
        <label for="media-author">{{ t("adminMedia.author") }} <span class="req">*</span></label>
        <input
          id="media-author"
          v-model="form.credit_author"
          type="text"
          maxlength="200"
          :aria-invalid="!!errors.credit_author"
          data-testid="media-author"
        />
        <span v-if="errors.credit_author" class="error" role="alert">{{
          errorText(errors.credit_author)
        }}</span>
      </div>
      <div class="field" :class="{ invalid: errors.credit_source_url }">
        <label for="media-source">{{ t("adminMedia.sourceUrl") }} <span class="req">*</span></label>
        <input
          id="media-source"
          v-model="form.credit_source_url"
          type="url"
          inputmode="url"
          maxlength="500"
          :aria-invalid="!!errors.credit_source_url"
          data-testid="media-source"
        />
        <span v-if="errors.credit_source_url" class="error" role="alert">{{
          errorText(errors.credit_source_url)
        }}</span>
      </div>
      <div v-if="form.license === 'other'" class="row2">
        <div class="field" :class="{ invalid: errors.license_name }">
          <label for="media-lname"
            >{{ t("adminMedia.licenseName") }} <span class="req">*</span></label
          >
          <input
            id="media-lname"
            v-model="form.license_name"
            type="text"
            maxlength="100"
            :aria-invalid="!!errors.license_name"
          />
          <span v-if="errors.license_name" class="error" role="alert">{{
            errorText(errors.license_name)
          }}</span>
        </div>
        <div class="field" :class="{ invalid: errors.license_url }">
          <label for="media-lurl"
            >{{ t("adminMedia.licenseUrl") }} <span class="req">*</span></label
          >
          <input
            id="media-lurl"
            v-model="form.license_url"
            type="url"
            inputmode="url"
            maxlength="500"
            :aria-invalid="!!errors.license_url"
          />
          <span v-if="errors.license_url" class="error" role="alert">{{
            errorText(errors.license_url)
          }}</span>
        </div>
      </div>
      <SwitchToggle v-model="form.credit_modified" :label="t('adminMedia.modified')" />
      <p v-if="hasErrors" class="hint warn" data-testid="media-unsaved">
        {{ t("adminMedia.creditUnsaved") }}
      </p>
    </template>

    <h3>{{ t("adminMedia.usage") }}</h3>
    <ul v-if="item.usage.length" class="usage" data-testid="media-usage">
      <li v-for="u in item.usage" :key="`${u.type}-${u.id}`">
        <span class="badge muted">{{ t(`adminMedia.usageType.${u.type}`) }}</span>
        <RouterLink :to="usageLink(u)">{{ u.label }}</RouterLink>
      </li>
    </ul>
    <p v-else class="hint">{{ t("adminMedia.unusedHint") }}</p>

    <div class="d-foot">
      <button type="button" class="btn del" data-testid="media-delete" @click="remove">
        {{ t("adminMedia.delete") }}
      </button>
      <p v-if="deleteError" class="error" role="alert" data-testid="media-delete-error">
        {{ deleteError }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { RouteLocationRaw } from "vue-router";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useAutosave } from "@/composables/useAutosave";
import {
  deleteMedia,
  fetchMediaFile,
  patchMedia,
  type MediaItem,
  type MediaPatch,
} from "@/api/admin/media";
import { extractApiError } from "@/api/errors";
import FocalPicker from "./FocalPicker.vue";
import MediaTilePreview from "./MediaTilePreview.vue";
import { creditErrors, LICENSE_VALUES, type CreditValues } from "./mediaRules";

const props = defineProps<{ item: MediaItem }>();
const emit = defineEmits<{
  close: [];
  patched: [id: number, patch: MediaPatch];
  deleted: [item: MediaItem, file?: Blob];
  reload: [];
}>();
const { t } = useI18n();

const form = reactive({
  alt_text: props.item.alt_text ?? "",
  fit: props.item.fit ?? "auto",
  focal_x: props.item.focal_x ?? 0.5,
  focal_y: props.item.focal_y ?? 0.5,
  is_published: props.item.is_published ?? true,
  license: props.item.license ?? "own",
  credit_author: props.item.credit_author ?? "",
  credit_source_url: props.item.credit_source_url ?? "",
  license_name: props.item.license_name ?? "",
  license_url: props.item.license_url ?? "",
  credit_modified: props.item.credit_modified ?? false,
});
const deleteError = ref("");

const isImage = computed(() => props.item.kind === "image" && props.item.url !== "");
const preview = computed<MediaItem>(() => ({ ...props.item, ...form }));
const errors = computed(() => creditErrors(form as CreditValues));
const hasErrors = computed(() => Object.keys(errors.value).length > 0);
const fitOptions = computed(() =>
  (["auto", "cover", "contain"] as const).map((v) => ({
    value: v,
    label: t(`adminMedia.fit.${v}`),
  })),
);

function errorText(code: "required" | "url"): string {
  return t(code === "url" ? "adminMedia.errUrl" : "adminMedia.errRequired");
}

function usageLink(u: MediaItem["usage"][number]): RouteLocationRaw {
  if (u.type === "chapter") return { name: "admin-chapter", params: { id: u.id } };
  if (u.type === "person") return { name: "admin-person" };
  return { name: "admin-chapters" };
}

function setFocal(x: number, y: number): void {
  form.focal_x = x;
  form.focal_y = y;
}

const autosave = useAutosave<MediaPatch>(
  async (value) => {
    const saved = await patchMedia(props.item.id, value);
    emit("patched", props.item.id, saved);
  },
  { onReload: () => emit("reload") },
);

/** Credit fields are sent only when complete, so the backend never rejects half-typed input. */
function payload(): MediaPatch {
  const base: MediaPatch = {
    alt_text: form.alt_text,
    fit: form.fit,
    focal_x: form.focal_x,
    focal_y: form.focal_y,
    is_published: form.is_published,
  };
  if (hasErrors.value) return base;
  return {
    ...base,
    license: form.license,
    credit_author: form.credit_author,
    credit_source_url: form.credit_source_url,
    license_name: form.license_name,
    license_url: form.license_url,
    credit_modified: form.credit_modified,
  };
}

watch(form, () => autosave.schedule(payload()), { deep: true });

async function remove(): Promise<void> {
  deleteError.value = "";
  if (props.item.usage.length > 0) {
    deleteError.value = t("adminMedia.inUse", { n: props.item.usage.length });
    return;
  }
  autosave.cancel();
  // Keep the file for the undo: the server deletes it together with the row.
  const file = await fetchMediaFile(props.item).catch(() => undefined);
  try {
    await deleteMedia(props.item.id);
  } catch (err) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    deleteError.value =
      status === 409 || status === 500
        ? t("adminMedia.inUseServer")
        : extractApiError(err, t("adminMedia.deleteFailed"));
    return;
  }
  emit("deleted", props.item, file);
}
</script>

<style scoped>
.detail {
  display: grid;
  gap: 4px;
}
.d-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
h2,
h3 {
  margin: 0;
}
h3 {
  margin-top: 14px;
  font-size: 0.95rem;
}
.d-top {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
  align-items: start;
  margin: 12px 0;
}
.doc-prev {
  min-height: 44px;
}
.usage {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.usage li {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
}
.usage a {
  color: var(--accent-text, var(--accent));
  font-weight: 600;
  overflow-wrap: anywhere;
}
.hint {
  font-size: 0.8rem;
  color: var(--muted);
}
.hint.warn {
  color: var(--warn);
}
.d-foot {
  margin-top: 16px;
  display: grid;
  gap: 8px;
}
.error {
  color: var(--err);
  font-size: 0.85rem;
  margin: 0;
}
</style>
