<script setup lang="ts">
import { nextTick, ref, watch } from "vue";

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
      input.value?.focus();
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
    class="radio-dialog"
    aria-labelledby="radio-key-title"
    data-testid="radio-key-dialog"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <form method="dialog" @submit.prevent="submit">
      <h2 id="radio-key-title">{{ $t("radio.key.title") }}</h2>
      <p>{{ $t("radio.key.prompt") }}</p>
      <label for="radio-key-input">{{ $t("radio.key.label") }}</label>
      <input
        id="radio-key-input"
        ref="input"
        v-model="value"
        type="password"
        autocomplete="off"
        :aria-invalid="error !== ''"
        aria-describedby="radio-key-error"
      />
      <p id="radio-key-error" class="radio-dialog__error" role="alert">
        <template v-if="error">{{ $t(`radio.key.${error}`) }}</template>
      </p>
      <div class="radio-dialog__row">
        <button type="button" class="radio-btn" @click="emit('close')">
          {{ $t("radio.key.cancel") }}
        </button>
        <button type="submit" class="radio-btn radio-btn--primary" :disabled="busy">
          {{ $t("radio.key.submit") }}
        </button>
      </div>
    </form>
  </dialog>
</template>
