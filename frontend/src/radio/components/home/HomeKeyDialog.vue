<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { TID } from "../../testids";

const props = defineProps<{ open: boolean; busy: boolean; error: "" | "wrong" | "error" }>();
const emit = defineEmits<{ (e: "submit", key: string): void; (e: "close"): void }>();

const dialog = ref<HTMLDialogElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const value = ref("");

watch(
  () => props.open,
  async (isOpen) => {
    const el = dialog.value;
    if (!el) return;
    if (isOpen) {
      value.value = "";
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
      await nextTick();
      input.value?.focus({ preventScroll: true });
    } else if (el.hasAttribute("open")) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  },
);

function submit(): void {
  const key = value.value.trim();
  if (key) emit("submit", key);
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="radio-key-title"
    :data-testid="TID.keyDialog"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <form method="dialog" @submit.prevent="submit">
      <h2 id="radio-key-title">{{ $t("radiohome.key.title") }}</h2>
      <p>{{ $t("radiohome.key.prompt") }}</p>
      <label for="radio-key-input">{{ $t("radiohome.key.label") }}</label>
      <input
        id="radio-key-input"
        ref="input"
        v-model="value"
        type="password"
        autocomplete="off"
        :aria-invalid="error !== ''"
        aria-describedby="radio-key-error"
      />
      <div id="radio-key-error" class="err" role="alert">
        <template v-if="error">{{ $t(`radiohome.key.${error}`) }}</template>
      </div>
      <div class="row">
        <button type="button" class="sec" @click="emit('close')">
          {{ $t("radiohome.key.cancel") }}
        </button>
        <button type="submit" class="pri" :disabled="busy">
          {{ $t("radiohome.key.submit") }}
        </button>
      </div>
    </form>
  </dialog>
</template>
