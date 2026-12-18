<template>
  <div class="row cert-row" :class="{ open }" data-testid="cert-row">
    <button
      type="button"
      class="handle drag-handle"
      :aria-label="`${displayName} - ${t('adminUi.dragHandle')}`"
      @keydown="handleKeydown"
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
    <button
      type="button"
      class="main cert-toggle"
      data-testid="cert-toggle"
      :aria-expanded="open"
      @click="emit('toggle')"
    >
      <b>{{ displayName }}</b>
      <span class="meta">
        {{ cert.issuer || t("adminChapters.cert.noIssuer") }} ·
        {{ dateLabel }}
        <span v-if="isRadio" class="badge" data-testid="badge-radio">{{
          t("adminChapters.cert.inRadio")
        }}</span>
        <span v-if="!cert.media" class="badge warn">{{
          t("adminChapters.badge.fileMissing")
        }}</span>
        <span v-if="missing" class="badge warn">{{
          t("adminUi.missingLang", { lang: missing })
        }}</span>
      </span>
    </button>
    <div class="acts">
      <button
        type="button"
        class="btn ghost del"
        data-testid="cert-delete"
        :aria-label="t('adminChapters.cert.delete')"
        @click="emit('remove')"
      >
        &times;
      </button>
    </div>

    <div v-if="open" class="cert-edit">
      <BiTextField
        v-model:de="cert.name_de"
        v-model:en="cert.name"
        :label="t('adminChapters.cert.name')"
        :limit="200"
      />
      <div class="row2 eq">
        <div class="field">
          <label :for="`${uid}-issuer`">{{ t("adminChapters.cert.issuer") }}</label>
          <input :id="`${uid}-issuer`" v-model="cert.issuer" maxlength="160" />
        </div>
        <div class="field">
          <label :for="`${uid}-date`">{{ t("adminChapters.cert.date") }}</label>
          <input :id="`${uid}-date`" v-model="cert.issue_date" type="date" />
        </div>
      </div>
      <BiTextField
        v-model:de="cert.description_de"
        v-model:en="cert.description"
        :label="t('adminChapters.cert.description')"
        multiline
        :rows="3"
      />
      <div class="field">
        <span class="lbl">{{ t("adminChapters.cert.file") }}</span>
        <div class="file-row">
          <template v-if="cert.media">
            <a
              class="btn ghost"
              :href="cert.media.url"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="cert-file-open"
              >{{ t("adminChapters.cert.fileOpen") }}</a
            >
            <button
              type="button"
              class="btn ghost"
              data-testid="cert-file-remove"
              @click="removeFile"
            >
              {{ t("adminChapters.cert.fileRemove") }}
            </button>
          </template>
          <input
            ref="fileInput"
            class="sr-only"
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
            :aria-label="t('adminChapters.cert.fileChoose')"
            data-testid="cert-file-input"
            @change="onPick"
          />
          <button type="button" class="btn" :disabled="uploading" @click="fileInput?.click()">
            {{
              uploading
                ? t("adminChapters.media.uploading")
                : cert.media
                  ? t("adminChapters.cert.fileReplace")
                  : t("adminChapters.cert.fileChoose")
            }}
          </button>
        </div>
        <span v-if="fileError" class="error" role="alert">{{ fileError }}</span>
      </div>
      <div v-if="technologies.length" class="field">
        <span class="lbl">{{ t("adminChapters.fields.technologies") }}</span>
        <div class="chips">
          <ChipToggle
            v-for="tech in technologies"
            :key="tech.id"
            :model-value="cert.technology_ids.includes(tech.id)"
            :label="tech.name"
            @update:model-value="toggleTech(tech.id)"
          />
        </div>
      </div>
      <SwitchToggle v-model="cert.is_published" :label="t('adminChapters.cert.visible')" />
      <p v-if="!complete" class="hint-line" data-testid="cert-incomplete">
        {{ t("adminChapters.cert.incomplete") }}
      </p>
      <div class="radio-hint" :class="{ warn: hint.kind === 'nofile' }" data-testid="cert-hint">
        <template v-if="hint.kind === 'nofile'">
          <b>{{ t("adminChapters.cert.hint.noFileTitle") }}</b>
          {{ t("adminChapters.cert.hint.noFileText") }}
        </template>
        <template v-else-if="hint.kind === 'other'">
          <b>{{ t("adminChapters.cert.hint.otherTitle") }}</b>
          {{ t("adminChapters.cert.hint.otherText", { name: hint.name }) }}
        </template>
        <template v-else>
          <b>{{ t("adminChapters.cert.hint.tileTitle", { label: tileLabel }) }}</b>
          {{ t("adminChapters.cert.hint.tileText") }}
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { adminCertificateApi, type ChapterKind } from "@/api/admin/chapters";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import { certComplete, certPayload, radioTileKey, type CertDraft } from "./chapterCertificates";

const cert = defineModel<CertDraft>("cert", { required: true });
const props = defineProps<{
  chapterId: number;
  kind: ChapterKind;
  open: boolean;
  /** This certificate is the one the radio shows. */
  isRadio: boolean;
  /** Display name of the radio certificate (hint of the others), "" if none. */
  radioName: string;
  technologies: Array<{ id: number; name: string }>;
  handleKeydown?: (e: KeyboardEvent) => void;
}>();
const emit = defineEmits<{ toggle: []; remove: [] }>();

const { t, locale } = useI18n();
const undoToast = useUndoToast();
const uid = `cert-${Math.random().toString(36).slice(2, 7)}`;
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const fileError = ref("");

const displayName = computed(
  () => cert.value.name_de.trim() || cert.value.name.trim() || t("adminChapters.cert.noName"),
);
const dateLabel = computed(() => {
  const iso = cert.value.issue_date;
  if (!iso) return t("adminChapters.cert.noDate");
  return new Date(`${iso}T12:00`).toLocaleDateString(locale.value === "de" ? "de-CH" : "en-GB");
});
const missing = computed(() => {
  const c = cert.value;
  if (!c.name.trim() && c.name_de.trim()) return "EN";
  if (c.name.trim() && !c.name_de.trim()) return "DE";
  return "";
});
const complete = computed(() => certComplete(cert.value));
const tileLabel = computed(() => t(`adminChapters.cert.tile.${radioTileKey(props.kind)}`));
const hint = computed<{ kind: "nofile" | "other" | "tile"; name: string }>(() => {
  if (!cert.value.media) return { kind: "nofile", name: "" };
  if (!props.isRadio && props.radioName) return { kind: "other", name: props.radioName };
  return { kind: "tile", name: "" };
});

let lastSent =
  cert.value.sid === null ? "" : JSON.stringify(certPayload(cert.value, props.chapterId));

const autosave = useAutosave<CertDraft>(async (snapshot) => {
  const payload = certPayload(snapshot, props.chapterId);
  if (cert.value.sid === null) {
    const created = await adminCertificateApi.create(payload);
    cert.value.sid = created.id;
  } else {
    await adminCertificateApi.update(cert.value.sid, payload);
  }
  lastSent = JSON.stringify(payload);
});

watch(
  cert,
  (value) => {
    if (!certComplete(value)) return;
    if (JSON.stringify(certPayload(value, props.chapterId)) === lastSent) return;
    autosave.schedule(JSON.parse(JSON.stringify(value)) as CertDraft);
  },
  { deep: true },
);

function toggleTech(id: number): void {
  const ids = cert.value.technology_ids;
  cert.value.technology_ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

async function onPick(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  uploading.value = true;
  fileError.value = "";
  try {
    const asset = await adminCertificateApi.upload(file);
    cert.value.media = { id: asset.id, url: asset.url };
  } catch {
    fileError.value = t("adminChapters.cert.fileError");
  } finally {
    uploading.value = false;
  }
}

function removeFile(): void {
  const previous = cert.value.media;
  if (!previous) return;
  cert.value.media = null;
  undoToast.show(t("adminChapters.cert.fileRemoved"), () => {
    cert.value.media = previous;
  });
}
</script>

<style scoped>
.cert-row {
  grid-template-columns: 44px minmax(0, 1fr) auto;
}
.cert-toggle {
  border: 0;
  background: none;
  text-align: left;
  min-height: 44px;
  padding: 6px 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.cert-edit {
  grid-column: 1 / -1;
  padding: 6px 8px 8px 14px;
  border-top: 1px solid var(--line);
  margin-top: 4px;
  display: grid;
  gap: 14px;
}
.file-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.hint-line {
  margin: 0;
  color: var(--warn);
  font-size: 0.85rem;
  font-weight: 700;
}
</style>
