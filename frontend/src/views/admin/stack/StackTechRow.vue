<template>
  <div class="row stack-row" :data-testid="`tech-row-${item.id}`">
    <button
      type="button"
      class="handle drag-handle"
      :aria-label="`${item.name}: ${t('adminUi.dragHandle')}`"
      :disabled="!sortable"
      @keydown="onHandleKeydown"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M9 5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM9 10.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM9 16a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"
        />
      </svg>
    </button>
    <div class="main">
      <input
        v-model="form.name"
        class="inline-name"
        type="text"
        maxlength="120"
        :aria-label="t('adminStack.name')"
        :aria-invalid="form.name.trim() === ''"
        data-testid="tech-name"
      />
      <input
        v-model="form.category"
        class="inline-cat"
        type="text"
        maxlength="80"
        list="stack-categories"
        :placeholder="t('adminStack.category')"
        :aria-label="`${item.name}: ${t('adminStack.category')}`"
        data-testid="tech-category"
      />
    </div>
    <LevelBars
      v-model="form.level"
      class="level-bars"
      :label="t('adminStack.levelOf', { name: item.name })"
    />
    <SwitchToggle
      v-model="form.show_in_radio"
      class="radio-switch"
      :label="t('adminStack.radio')"
    />
    <button
      type="button"
      class="btn ghost del"
      :aria-label="t('adminStack.delete', { name: item.name })"
      data-testid="tech-delete"
      @click="onRemove"
    >
      &times;
    </button>
  </div>
</template>

<script setup lang="ts">
import { reactive, watch } from "vue";
import { useI18n } from "vue-i18n";
import LevelBars from "@/components/admin/ui/LevelBars.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useAutosave } from "@/composables/useAutosave";
import type { StackTech, StackTechWrite } from "@/api/admin/stack";

type Fields = Pick<StackTechWrite, "name" | "category" | "level" | "show_in_radio">;

const props = defineProps<{
  item: StackTech;
  sortable: boolean;
  onHandleKeydown: (e: KeyboardEvent) => void;
  save: (id: number, fields: Fields) => Promise<unknown>;
  reload: () => void;
}>();
const emit = defineEmits<{
  change: [id: number, fields: Fields];
  remove: [item: StackTech];
}>();
const { t } = useI18n();

const form = reactive<Fields>({
  name: props.item.name,
  category: props.item.category,
  level: props.item.level,
  show_in_radio: props.item.show_in_radio,
});

const autosave = useAutosave<Fields>((fields) => props.save(props.item.id, fields), {
  onReload: props.reload,
});

watch(form, () => {
  const fields: Fields = {
    name: form.name,
    category: form.category.trim(),
    level: form.level,
    show_in_radio: form.show_in_radio,
  };
  emit("change", props.item.id, fields);
  // An empty name is not saved (the API requires it); the field is marked invalid.
  if (fields.name.trim() !== "") autosave.schedule({ ...fields, name: fields.name.trim() });
});

function onRemove(): void {
  autosave.cancel();
  emit("remove", props.item);
}
</script>

<style scoped>
.stack-row {
  grid-template-columns: 44px minmax(0, 1fr) auto auto 44px;
  grid-template-areas: "h n l r d";
}
.stack-row .handle {
  grid-area: h;
}
.stack-row .main {
  grid-area: n;
  display: grid;
  gap: 2px;
}
.stack-row .level-bars {
  grid-area: l;
}
.stack-row .radio-switch {
  grid-area: r;
}
.stack-row .del {
  grid-area: d;
}
.handle:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.inline-name,
.inline-cat {
  width: 100%;
  min-width: 0;
  height: 40px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: none;
}
.inline-name {
  font-weight: 700;
}
.inline-cat {
  height: 32px;
  font-size: 0.82rem;
  color: var(--muted);
}
.inline-name:hover,
.inline-name:focus,
.inline-cat:hover,
.inline-cat:focus {
  border-color: var(--line);
  background: var(--bg);
}
.inline-name[aria-invalid="true"] {
  border-color: var(--err);
}
@media (max-width: 720px) {
  .stack-row {
    /* Name and category get the full width; level and radio switch share the second row. */
    grid-template-columns: 44px minmax(0, 1fr) auto 44px;
    grid-template-areas: "h n n d" "h l r r";
    row-gap: 6px;
    align-items: center;
  }
  .stack-row .level-bars {
    justify-self: start;
  }
  .stack-row .radio-switch {
    justify-self: end;
  }
  .inline-name,
  .inline-cat {
    border-color: var(--line);
    min-height: 44px;
  }
}
</style>
