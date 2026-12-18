<template>
  <div class="tile-prev">
    <div class="lbl">{{ t("adminMedia.tilePreview") }}</div>
    <div class="tile" :class="{ 'has-img': isImage }" data-testid="media-tile">
      <img
        v-if="isImage"
        :src="item.url"
        alt=""
        :style="{ objectPosition: position }"
        :class="{ contain: fit === 'contain' }"
        draggable="false"
      />
      <span v-else class="doc" aria-hidden="true">PDF</span>
    </div>
    <p class="hint">{{ t("adminMedia.tileHint", { fit: t(`adminMedia.fit.${fit}`) }) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { MediaItem } from "@/api/admin/media";
import { effectiveFit, focalPosition } from "./mediaRules";

const props = defineProps<{ item: MediaItem }>();
const { t } = useI18n();

const isImage = computed(() => props.item.kind === "image" && props.item.url !== "");
const fit = computed(() => effectiveFit(props.item));
const position = computed(() => focalPosition(props.item.focal_x, props.item.focal_y));
</script>

<style scoped>
.lbl {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 6px;
}
.hint {
  font-size: 0.8rem;
  color: var(--muted);
  margin: 6px 0 0;
}
/* Same box as the radio tile: 4:3, dashed frame, rounded. */
.tile {
  position: relative;
  overflow: hidden;
  aspect-ratio: 4 / 3;
  width: 100%;
  max-width: 220px;
  border-radius: 16px;
  border: 2px dashed var(--line);
  background: var(--surface);
  display: grid;
  place-items: center;
}
.tile.has-img {
  border-style: solid;
}
.tile img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.tile img.contain {
  object-fit: contain;
  box-sizing: border-box;
  padding: 8px;
  background: #fff;
}
.doc {
  font-weight: 800;
  letter-spacing: 0.1em;
  color: var(--muted);
}
</style>
