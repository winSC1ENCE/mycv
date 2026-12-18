<template>
  <AdminCard :title="t('adminApplicationDetail.pdf')">
    <div class="row2 eq">
      <div class="field">
        <span class="lbl">{{ t("adminApplicationDetail.pdfDoc") }}</span>
        <SegControl
          v-model="doc"
          :options="docOptions"
          :aria-label="t('adminApplicationDetail.pdfDoc')"
        />
      </div>
      <div class="field">
        <span class="lbl">{{ t("adminApplicationDetail.pdfLang") }}</span>
        <SegControl
          v-model="lang"
          :options="langOptions"
          :aria-label="t('adminApplicationDetail.pdfLang')"
        />
      </div>
    </div>

    <template v-if="doc === 'cv'">
      <div class="field">
        <span class="lbl">{{ t("adminApplicationDetail.pdfFormat") }}</span>
        <SegControl
          v-model="variant"
          :options="variantOptions"
          :aria-label="t('adminApplicationDetail.pdfFormat')"
        />
      </div>
      <div v-if="variant === 'full' && projects.length" class="field">
        <span class="lbl">{{
          t("adminApplicationDetail.pdfChapters", {
            n: selected.length,
            total: projects.length,
          })
        }}</span>
        <div
          class="chips"
          role="group"
          :aria-label="
            t('adminApplicationDetail.pdfChapters', { n: selected.length, total: projects.length })
          "
        >
          <ChipToggle
            v-for="p in projects"
            :key="p.slug"
            :model-value="selected.includes(p.slug)"
            :label="p.name"
            color="var(--c-proj)"
            @update:model-value="toggleProject(p.slug, $event)"
          />
        </div>
        <span class="hint">{{ t("adminApplicationDetail.pdfChaptersHint") }}</span>
      </div>
    </template>

    <p v-if="!canExport" class="hint">{{ t("adminApplicationDetail.pdfNeedCompany") }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button
      class="btn"
      type="button"
      :disabled="busy || !canExport"
      data-testid="app-pdf"
      @click="run"
    >
      {{ busy ? t("adminApplicationDetail.pdfBusy") : t("adminApplicationDetail.pdfCreate") }}
    </button>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import {
  exportCvPdf,
  exportDocPdf,
  getPdfOptions,
  type PdfLang,
  type PdfOptions,
} from "@/api/admin/applications";
import { useUndoToast } from "@/composables/useUndoToast";
import { downloadBlob } from "@/utils/downloadBlob";
import { renderMermaidImages } from "@/utils/readme";
import { slugify } from "@/utils/slugify";

export interface PdfTexts {
  content: string;
  content_de: string;
  letter_content: string;
  letter_content_de: string;
}

type DocKind = "cv" | "readme" | "letter" | "letterReadme";

const props = defineProps<{
  name: string;
  texts: PdfTexts;
  canExport: boolean;
  /** Saves pending edits and resolves with the application id (null when it cannot be saved). */
  ensureSaved: () => Promise<number | null>;
}>();

const { t } = useI18n();
const undoToast = useUndoToast();
const doc = ref<DocKind>("letter");
const lang = ref<PdfLang>("de");
const variant = ref<"onepager" | "full">("onepager");
const options = ref<PdfOptions | null>(null);
const selected = ref<string[]>([]);
const busy = ref(false);
const error = ref("");

const projects = computed(() => options.value?.projects ?? []);
const docOptions = computed(() => [
  { value: "cv" as DocKind, label: t("adminApplicationDetail.docCv") },
  { value: "readme" as DocKind, label: t("adminApplicationDetail.docReadme") },
  { value: "letter" as DocKind, label: t("adminApplicationDetail.docLetter") },
  { value: "letterReadme" as DocKind, label: t("adminApplicationDetail.docLetterReadme") },
]);
const langOptions = computed(() => [
  { value: "de" as PdfLang, label: t("adminUi.langDe") },
  { value: "en" as PdfLang, label: t("adminUi.langEn") },
]);
const variantOptions = computed(() => [
  { value: "onepager" as const, label: t("adminApplicationDetail.formatOnepager") },
  { value: "full" as const, label: t("adminApplicationDetail.formatFull") },
]);

onMounted(async () => {
  try {
    options.value = await getPdfOptions();
    selected.value = options.value.projects.filter((p) => p.show_in_pdf).map((p) => p.slug);
    variant.value = options.value.person_default.variant;
  } catch {
    // the CV export then runs with the server defaults; README and letter do not need them
  }
});

function toggleProject(slug: string, on: boolean): void {
  selected.value = on ? [...selected.value, slug] : selected.value.filter((s) => s !== slug);
}

/** Mirror the backend's DE to EN fallback so the rasterised diagrams match the rendered body. */
function bodyOf(kind: "readme" | "letter"): string {
  const { content, content_de, letter_content, letter_content_de } = props.texts;
  if (kind === "readme") return lang.value === "de" ? content_de || content : content;
  return lang.value === "de" ? letter_content_de || letter_content : letter_content;
}

async function run(): Promise<void> {
  error.value = "";
  busy.value = true;
  try {
    const id = await props.ensureSaved();
    if (id === null) throw new Error("not saved");
    const baseUrl = `${window.location.origin}/`;
    const base = slugify(props.name) || "application";
    let blob: Blob;
    let filename: string;
    if (doc.value === "cv") {
      const defaults = options.value?.person_default;
      const choice = {
        design: variant.value === "full" ? ("a" as const) : (defaults?.design ?? "a"),
        variant: variant.value,
        palette: defaults?.palette ?? "",
      };
      blob = await exportCvPdf(
        lang.value,
        baseUrl,
        choice,
        variant.value === "full" && projects.value.length ? selected.value : undefined,
      );
      filename = `${base}-cv-${lang.value}.pdf`;
    } else if (doc.value === "readme") {
      blob = await exportDocPdf({
        id,
        lang: lang.value,
        doc: "readme",
        svgs: await renderMermaidImages(bodyOf("readme")),
        baseUrl,
      });
      filename = `${base}.pdf`;
    } else {
      const withReadme = doc.value === "letterReadme";
      blob = await exportDocPdf({
        id,
        lang: lang.value,
        doc: "letter",
        svgs: await renderMermaidImages(bodyOf("letter")),
        baseUrl,
        includeReadme: withReadme,
        readmeSvgs: withReadme ? await renderMermaidImages(bodyOf("readme")) : [],
      });
      filename = `${base}${withReadme ? "-letter-with-readme" : "-letter"}.pdf`;
    }
    downloadBlob(blob, filename);
    undoToast.notify(t("adminApplicationDetail.pdfDone"));
  } catch {
    error.value = t("adminApplicationDetail.pdfError");
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.field {
  margin-bottom: 12px;
}
.hint {
  font-size: 0.78rem;
  color: var(--muted);
  display: block;
  margin: 4px 0 10px;
}
</style>
