<template>
  <div class="sortable" ref="root">
    <VueDraggable
      v-bind="$attrs"
      v-model="localItems"
      :handle="handle"
      :disabled="disabled"
      @end="onEnd"
    >
      <div v-for="(element, index) in localItems" :key="element.id" class="sortable__item">
        <slot
          name="item"
          :item="element"
          :index="index"
          :move="(delta: number) => move(index, delta)"
          :on-handle-keydown="(e: KeyboardEvent) => onHandleKeydown(e, index)"
        />
      </div>
    </VueDraggable>
    <span class="sr-only" role="status" aria-live="polite">{{ announcement }}</span>
  </div>
</template>

<script setup lang="ts" generic="T extends { id: number }">
import { nextTick, ref, watch } from "vue";
import { VueDraggable } from "vue-draggable-plus";
import { useI18n } from "vue-i18n";

/**
 * Drag-sortable list. Slot "item" receives `item`, `index`, `move(delta)` and
 * `onHandleKeydown`: bind the latter to the keydown of the drag handle
 * (`.drag-handle`) so that Alt + arrow up/down reorders by keyboard. Emits `reorder` with the
 * new id order after every drag or keyboard move. Class and attributes (e.g. `class="list"`)
 * go to the draggable container, not to the wrapper.
 */
defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{ items: T[]; handle?: string; disabled?: boolean }>(), {
  handle: ".drag-handle",
  disabled: false,
});
const emit = defineEmits<{ reorder: [ids: number[]] }>();
const { t } = useI18n();

const root = ref<HTMLElement | null>(null);
const announcement = ref("");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const localItems = ref([...props.items]) as any;

watch(
  () => props.items,
  (next: T[]) => {
    localItems.value = [...next];
  },
);

function emitOrder(): void {
  const list = localItems.value as T[];
  emit(
    "reorder",
    list.map((item) => item.id),
  );
}

function onEnd(): void {
  emitOrder();
}

/** Move the item at `index` by `delta` positions (clamped) and keep the focus on its handle. */
async function move(index: number, delta: number): Promise<void> {
  const list = localItems.value as T[];
  const target = Math.min(list.length - 1, Math.max(0, index + delta));
  if (target === index) return;
  const [item] = list.splice(index, 1);
  list.splice(target, 0, item);
  localItems.value = [...list];
  announcement.value = t("adminUi.movedTo", { pos: target + 1, total: list.length });
  emitOrder();
  await nextTick();
  const wrappers = root.value?.querySelectorAll<HTMLElement>(".sortable__item");
  wrappers?.[target]?.querySelector<HTMLElement>(props.handle)?.focus();
}

function onHandleKeydown(e: KeyboardEvent, index: number): void {
  if (!e.altKey) return;
  if (e.key === "ArrowUp") {
    e.preventDefault();
    void move(index, -1);
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    void move(index, 1);
  }
}
</script>

<style scoped>
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
