<template>
  <AdminCard :title="title">
    <BiTextField
      v-model:de="de"
      v-model:en="en"
      :label="t('adminApplicationDetail.text')"
      multiline
      :rows="rows"
      :limit="limit"
    />
    <div class="tools">
      <button class="btn ghost" type="button" @click="insertTemplate">
        {{ t("adminApplicationDetail.template") }}
      </button>
      <button
        class="btn ghost"
        type="button"
        :aria-expanded="previewOpen"
        :aria-controls="previewId"
        @click="previewOpen = !previewOpen"
      >
        {{
          previewOpen
            ? t("adminApplicationDetail.previewHide")
            : t("adminApplicationDetail.previewShow")
        }}
      </button>
    </div>
    <p class="hint">{{ t("adminApplicationDetail.placeholders") }}</p>
    <div v-if="previewOpen" :id="previewId" class="preview">
      <SegControl
        v-model="previewLang"
        :options="langOptions"
        mini
        :aria-label="t('adminApplicationDetail.previewLang')"
      />
      <ReadmePreview
        v-if="previewText.trim()"
        :markdown="previewText"
        :ctx="ctx"
        :badge-key="badgeKey"
        :badge-value="badgeValue"
        :preserve-blanks="doc === 'letter'"
      />
      <p v-else class="hint">{{ t("adminApplicationDetail.previewEmpty") }}</p>
    </div>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import ReadmePreview from "@/components/base/ReadmePreview.vue";
import { useUndoToast } from "@/composables/useUndoToast";
import type { ReadmeContext } from "@/utils/readme";
import { starterFor, type Lang } from "./starters";

const props = withDefaults(
  defineProps<{
    title: string;
    doc: "readme" | "letter";
    ctx: ReadmeContext;
    badgeKey: string;
    badgeValue: string;
    rows?: number;
    limit?: number;
  }>(),
  { rows: 10, limit: 20000 },
);
const de = defineModel<string>("de", { required: true });
const en = defineModel<string>("en", { required: true });

const { t } = useI18n();
const undoToast = useUndoToast();
const previewOpen = ref(false);
const previewLang = ref<Lang>("de");
const previewId = `preview-${props.doc}`;
const langOptions = computed(() => [
  { value: "de" as Lang, label: t("adminUi.langDe") },
  { value: "en" as Lang, label: t("adminUi.langEn") },
]);
const previewText = computed(() => (previewLang.value === "de" ? de.value : en.value));

/** Fill the previewed language with the starter text; "Rueckgaengig" restores the old text. */
function insertTemplate(): void {
  const lang = previewLang.value;
  const model = lang === "de" ? de : en;
  const before = model.value;
  model.value = starterFor(props.doc, lang);
  undoToast.show(t("adminApplicationDetail.templateApplied"), () => {
    model.value = before;
  });
}
</script>

<style scoped>
.tools {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.preview {
  display: grid;
  gap: 12px;
  margin-top: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg);
  overflow-x: auto;
}
.hint {
  font-size: 0.78rem;
  color: var(--muted);
  margin: 0;
}
</style>
