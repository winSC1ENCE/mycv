<script setup lang="ts">
import RadioIcon from "../icons/RadioIcon.vue";
import HomeTools from "./HomeTools.vue";

defineProps<{
  /** True when an access key is active. */
  keyActive: boolean;
}>();
const emit = defineEmits<{ (e: "key"): void }>();
</script>

<template>
  <header class="top">
    <div class="brand">
      <span class="logo"><RadioIcon name="logo" /></span>
      <span>
        <h1 class="bt">{{ $t("radiohome.brand") }}</h1>
      </span>
    </div>
    <HomeTools :key-active="keyActive" @key="emit('key')" />
  </header>
</template>
