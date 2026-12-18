<template>
  <div class="bilingual" :data-show="lang">
    <div class="langbar">
      <SegControl
        v-model="lang"
        :options="langOptions"
        mini
        :aria-label="t('adminUi.langSwitch')"
      />
    </div>
    <div class="cols">
      <div
        v-for="l in langs"
        :key="l"
        class="col field"
        :class="{ missing: isMissing(l), invalid: over(l) }"
        :data-lang="l"
      >
        <label :for="`${uid}-${l}`">
          {{ label }}
          <span class="lang-tag">{{ l.toUpperCase() }}</span>
          <span v-if="required" class="req" aria-hidden="true">*</span>
          <span v-if="isMissing(l)" class="badge warn">{{
            t("adminUi.missingLang", { lang: l.toUpperCase() })
          }}</span>
        </label>
        <textarea
          v-if="multiline"
          :id="`${uid}-${l}`"
          :value="value(l)"
          :rows="rows"
          :maxlength="limit"
          :lang="l"
          @input="onInput(l, $event)"
        ></textarea>
        <input
          v-else
          :id="`${uid}-${l}`"
          type="text"
          :value="value(l)"
          :maxlength="limit"
          :lang="l"
          @input="onInput(l, $event)"
        />
        <span class="hint">
          <template v-if="limit">{{
            t("adminUi.counter", { count: value(l).length, limit })
          }}</template>
          <template v-else-if="hint">{{ hint }}</template>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import SegControl from "@/components/admin/ui/SegControl.vue";

type Lang = "de" | "en";

const props = withDefaults(
  defineProps<{
    label: string;
    de: string;
    en: string;
    multiline?: boolean;
    rows?: number;
    /** Character limit (also shows a counter). */
    limit?: number;
    required?: boolean;
    hint?: string;
  }>(),
  { rows: 5, limit: undefined, hint: undefined },
);
const emit = defineEmits<{ "update:de": [value: string]; "update:en": [value: string] }>();
const { t } = useI18n();

const uid = `bi-${Math.random().toString(36).slice(2, 7)}`;
const langs: Lang[] = ["de", "en"];
const lang = ref<Lang>("de");
const langOptions = computed(() => [
  { value: "de" as Lang, label: `${t("adminUi.langDe")}${isMissing("de") ? " *" : ""}` },
  { value: "en" as Lang, label: `${t("adminUi.langEn")}${isMissing("en") ? " *" : ""}` },
]);

function value(l: Lang): string {
  return l === "de" ? props.de : props.en;
}
function isMissing(l: Lang): boolean {
  return value(l).trim() === "";
}
function over(l: Lang): boolean {
  return props.limit !== undefined && value(l).length > props.limit;
}
function onInput(l: Lang, e: Event): void {
  const v = (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  if (l === "de") emit("update:de", v);
  else emit("update:en", v);
}
</script>

<style scoped>
.langbar {
  display: none;
  margin-bottom: 12px;
}
.cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.field {
  display: grid;
  gap: 6px;
  align-content: start;
  margin-bottom: 14px;
}
.field label {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
  letter-spacing: 0.02em;
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.lang-tag {
  font-size: 0.7rem;
  letter-spacing: 0.12em;
}
.field input,
.field textarea {
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--bg);
}
.field textarea {
  height: auto;
  min-height: 120px;
  resize: vertical;
  line-height: 1.45;
}
.field.missing input,
.field.missing textarea {
  border-color: var(--warn);
  background: var(--warn-soft);
}
.field.invalid input,
.field.invalid textarea {
  border-color: var(--err);
}
.hint {
  font-size: 0.78rem;
  color: var(--muted);
  min-height: 1.45em;
  line-height: 1.45;
  display: block;
}
.field.invalid .hint {
  color: var(--err);
  font-weight: 700;
}
.req {
  color: var(--err);
}
.badge {
  font-size: 0.72rem;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
}
@media (max-width: 720px) {
  .langbar {
    display: block;
  }
  .cols {
    grid-template-columns: 1fr;
  }
  .bilingual[data-show="de"] .col[data-lang="en"],
  .bilingual[data-show="en"] .col[data-lang="de"] {
    display: none;
  }
}
</style>
