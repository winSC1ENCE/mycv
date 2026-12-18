<template>
  <div class="photo-slot" :data-testid="testid">
    <div class="photo-slot__label">{{ label }}</div>
    <div class="photo-slot__box">
      <img v-if="url" :src="url" alt="" class="photo-slot__img" />
      <span v-else class="photo-slot__none">{{ t("adminPerson.photos.none") }}</span>
    </div>
    <div class="photo-slot__acts">
      <label class="btn" :class="{ disabled: busy }">
        <input
          ref="input"
          class="sr-only"
          type="file"
          accept="image/*"
          :disabled="busy"
          :aria-label="`${url ? t('adminPerson.photos.replace') : t('adminPerson.photos.add')}: ${label}`"
          @change="onPick"
        />
        {{
          busy
            ? t("adminPerson.photos.uploading")
            : url
              ? t("adminPerson.photos.replace")
              : t("adminPerson.photos.add")
        }}
      </label>
      <button
        v-if="url"
        type="button"
        class="btn ghost del"
        :aria-label="`${t('adminPerson.photos.remove')}: ${label}`"
        @click="emit('remove')"
      >
        {{ t("adminPerson.photos.remove") }}
      </button>
    </div>
    <p v-if="error" class="photo-slot__err" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { personAdminApi } from "@/api/admin/person";
import type { MediaAsset } from "@/api/types";

const MAX_BYTES = 5 * 1024 * 1024;

defineProps<{ label: string; url: string | null; testid: string }>();
const emit = defineEmits<{ uploaded: [asset: MediaAsset]; remove: [] }>();
const { t } = useI18n();

const input = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const error = ref("");

async function onPick(e: Event): Promise<void> {
  const el = e.target as HTMLInputElement;
  const file = el.files?.[0];
  error.value = "";
  if (!file) return;
  if (!file.type.startsWith("image/") || file.size > MAX_BYTES) {
    error.value = t("adminPerson.photos.uploadFailed");
    el.value = "";
    return;
  }
  busy.value = true;
  try {
    emit("uploaded", await personAdminApi.uploadImage(file));
  } catch {
    error.value = t("adminPerson.photos.uploadFailed");
  } finally {
    busy.value = false;
    el.value = "";
  }
}
</script>

<style scoped>
.photo-slot {
  display: grid;
  gap: 10px;
  align-content: start;
}
.photo-slot__label {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
}
.photo-slot__box {
  width: 140px;
  height: 140px;
  border-radius: 50%;
  border: 1px dashed var(--line);
  background: var(--bg);
  display: grid;
  place-items: center;
  overflow: hidden;
}
.photo-slot__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.photo-slot__none {
  font-size: 0.78rem;
  color: var(--muted);
}
.photo-slot__acts {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.photo-slot__acts .btn {
  position: relative;
  min-height: 44px;
  cursor: pointer;
}
.photo-slot__acts .btn:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.photo-slot__err {
  margin: 0;
  color: var(--err);
  font-size: 0.82rem;
  font-weight: 700;
}
</style>
