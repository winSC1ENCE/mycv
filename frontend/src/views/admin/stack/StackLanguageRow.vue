<template>
  <div class="row lang-row" :data-testid="`lang-row-${item.id}`">
    <button
      type="button"
      class="handle drag-handle"
      :aria-label="`${label}: ${t('adminUi.dragHandle')}`"
      @keydown="onHandleKeydown"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M9 5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM9 10.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM9 16a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"
        />
      </svg>
    </button>
    <div class="lang-names">
      <input
        v-model="form.name_de"
        type="text"
        maxlength="80"
        :placeholder="t('adminUi.langDe')"
        :aria-label="t('adminStack.langNameDe')"
        data-testid="lang-name-de"
      />
      <input
        v-model="form.name"
        type="text"
        maxlength="80"
        :placeholder="t('adminUi.langEn')"
        :aria-label="t('adminStack.langNameEn')"
        :aria-invalid="form.name.trim() === ''"
        data-testid="lang-name-en"
      />
      <input
        :value="form.code"
        class="code"
        type="text"
        maxlength="3"
        :placeholder="t('adminStack.code')"
        :aria-label="t('adminStack.code')"
        :aria-invalid="!codeOk"
        data-testid="lang-code"
        @input="onCode"
      />
    </div>
    <SegControl
      v-model="form.cefr"
      class="cefr"
      :options="cefrOptions"
      :aria-label="t('adminStack.cefrOf', { name: label })"
    />
    <button
      type="button"
      class="btn ghost del"
      :aria-label="t('adminStack.delete', { name: label })"
      data-testid="lang-delete"
      @click="onRemove"
    >
      &times;
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { useI18n } from "vue-i18n";
import SegControl from "@/components/admin/ui/SegControl.vue";
import { useAutosave } from "@/composables/useAutosave";
import { CEFR_LEVELS, type Cefr, type StackLanguage } from "@/api/admin/stack";
import { isValidLanguage, normalizeCode } from "./stackLogic";

interface Fields {
  name: string;
  name_de: string;
  code: string;
  cefr: Cefr;
}

const props = defineProps<{
  item: StackLanguage;
  onHandleKeydown: (e: KeyboardEvent) => void;
  save: (id: number, fields: Fields) => Promise<unknown>;
  reload: () => void;
}>();
const emit = defineEmits<{ remove: [item: StackLanguage] }>();
const { t } = useI18n();

const form = reactive<Fields>({
  name: props.item.name,
  name_de: props.item.name_de,
  code: props.item.code,
  cefr: props.item.cefr,
});
const cefrOptions = CEFR_LEVELS.map((value) => ({ value, label: value }));
const label = computed(() => form.name_de || form.name || t("adminStack.language"));
const codeOk = computed(() => /^[A-Z]{2,3}$/.test(form.code));

const autosave = useAutosave<Fields>((fields) => props.save(props.item.id, fields), {
  onReload: props.reload,
});

function onCode(e: Event): void {
  const input = e.target as HTMLInputElement;
  form.code = normalizeCode(input.value);
  input.value = form.code;
}

watch(form, () => {
  // Name and code are required by the API; incomplete input is marked and not saved.
  if (isValidLanguage(form.name, form.code)) {
    autosave.schedule({ ...form, name: form.name.trim(), name_de: form.name_de.trim() });
  }
});

function onRemove(): void {
  autosave.cancel();
  emit("remove", props.item);
}
</script>

<style scoped>
.lang-row {
  grid-template-columns: 44px minmax(0, 1fr) auto 44px;
}
.lang-names {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 72px;
  gap: 8px;
}
.lang-names input {
  min-width: 0;
  height: 44px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--bg);
}
.lang-names input[aria-invalid="true"] {
  border-color: var(--err);
}
.code {
  text-transform: uppercase;
  text-align: center;
}
@media (max-width: 720px) {
  .lang-row {
    grid-template-columns: 44px minmax(0, 1fr) 44px;
    gap: 6px 4px;
    padding-bottom: 10px;
  }
  .lang-row .lang-names {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .lang-row .lang-names .code {
    grid-column: 1 / -1;
  }
  .lang-row .cefr {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>
