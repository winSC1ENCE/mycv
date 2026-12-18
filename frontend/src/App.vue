<script setup lang="ts">
import { computed, onMounted } from "vue";
import { storeToRefs } from "pinia";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { useCvStore } from "@/stores/cv";
import { useLocaleStore } from "@/stores/locale";
import { useAccessKey } from "@/composables/useAccessKey";
import ErrorBoundary from "@/components/base/ErrorBoundary.vue";

const cvStore = useCvStore();
const localeStore = useLocaleStore();
const { cv } = storeToRefs(cvStore);
const { locale } = storeToRefs(localeStore);
const { t, locale: i18nLocale } = useI18n();
const route = useRoute();
// The radio and the admin bring their own frame.
const showChrome = computed(() => route.meta.layout !== "radio" && route.meta.layout !== "admin");

useAccessKey();

onMounted(() => {
  cvStore.load();
});
</script>

<template>
  <header v-if="showChrome" class="header">
    <div class="container header__row">
      <router-link :to="{ name: 'home' }" class="header__brand">
        {{ cv ? cv.full_name : "mycv" }}
      </router-link>
      <div class="header__actions">
        <button
          type="button"
          class="button button--ghost"
          :aria-label="t('actions.toggle_language')"
          @click="
            localeStore.toggle();
            i18nLocale = locale;
          "
        >
          {{ locale === "en" ? "DE" : "EN" }}
        </button>
      </div>
    </div>
  </header>

  <main>
    <ErrorBoundary>
      <router-view />
    </ErrorBoundary>
  </main>

  <footer v-if="showChrome" class="footer">
    <div class="container">
      <p>© {{ new Date().getFullYear() }} {{ cv ? cv.full_name : "" }}</p>
    </div>
  </footer>
</template>
