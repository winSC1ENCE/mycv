<script setup lang="ts">
import CreditLine from "./CreditLine.vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { MEDIA_PREFIX } from "../testids";
import type { ChapterMedia } from "../types";
import { tileSrcset } from "./mediaView";
import { wrapIndex } from "./tiles";

/**
 * Large view of the chapter images (#140): native modal dialog (top layer, focus
 * trap, Escape), previous/next by buttons, arrow keys and horizontal swipe.
 * Pointer and click events stay inside, so the player does not step or hold.
 */
const props = defineProps<{ images: readonly ChapterMedia[]; start: number }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();

const dialog = ref<HTMLDialogElement | null>(null);
const index = ref(Math.max(0, Math.min(props.start, props.images.length - 1)));
const item = computed(() => props.images[index.value] ?? null);
const srcset = computed(() => (item.value === null ? "" : tileSrcset(item.value)));
const many = computed(() => props.images.length > 1);

function step(delta: number): void {
  index.value = wrapIndex(index.value, delta, props.images.length);
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === "ArrowRight") step(1);
  else if (e.key === "ArrowLeft") step(-1);
  else return;
  e.preventDefault();
  e.stopPropagation();
}

// Horizontal swipe: at least 40 px and more horizontal than vertical.
let startX = 0;
let startY = 0;
let tracking = false;
function onPointerdown(e: PointerEvent): void {
  e.stopPropagation();
  tracking = true;
  startX = e.clientX;
  startY = e.clientY;
}
function onPointerup(e: PointerEvent): void {
  e.stopPropagation();
  if (!tracking) return;
  tracking = false;
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  if (many.value && Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
}

/** Close the dialog; the `close` event tells the stage (fallback without dialog support). */
function close(): void {
  const d = dialog.value;
  if (d !== null && typeof d.close === "function" && d.open) d.close();
  else emit("close");
}

function onBackdrop(e: MouseEvent): void {
  e.stopPropagation();
  if (e.target === dialog.value) close();
}

onMounted(() => {
  const d = dialog.value;
  if (d === null) return;
  if (typeof d.showModal === "function") d.showModal();
  else d.setAttribute("open", "");
});
onBeforeUnmount(() => {
  const d = dialog.value;
  if (d !== null && typeof d.close === "function" && d.open) d.close();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="zoom"
    :aria-label="t('radiomedia.zoom.label')"
    :data-testid="`${MEDIA_PREFIX}zoom`"
    @close="emit('close')"
    @keydown="onKeydown"
    @click="onBackdrop"
    @pointerdown="onPointerdown"
    @pointerup="onPointerup"
    @pointercancel.stop="tracking = false"
    @pointermove.stop
  >
    <figure v-if="item !== null">
      <img
        :key="item.url ?? ''"
        :data-testid="`${MEDIA_PREFIX}zoom-img`"
        :src="item.url ?? ''"
        :srcset="srcset || undefined"
        :sizes="srcset ? '100vw' : undefined"
        :alt="item.alt_text"
        decoding="async"
      />
      <figcaption>
        <span v-if="many" class="n" :data-testid="`${MEDIA_PREFIX}zoom-count`"
          >{{ index + 1 }} / {{ images.length }}</span
        >
        <span v-if="item.alt_text">{{ item.alt_text }}</span>
        <CreditLine v-if="item.credit" :credit="item.credit" n="zoom" />
      </figcaption>
    </figure>
    <button
      type="button"
      class="zb x"
      :aria-label="t('radiomedia.zoom.close')"
      :data-testid="`${MEDIA_PREFIX}zoom-close`"
      @click.stop="close"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
    <template v-if="many">
      <button
        type="button"
        class="zb prev"
        :aria-label="t('radiomedia.zoom.prev')"
        :data-testid="`${MEDIA_PREFIX}zoom-prev`"
        @click.stop="step(-1)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
      </button>
      <button
        type="button"
        class="zb next"
        :aria-label="t('radiomedia.zoom.next')"
        :data-testid="`${MEDIA_PREFIX}zoom-next`"
        @click.stop="step(1)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
      </button>
    </template>
  </dialog>
</template>
