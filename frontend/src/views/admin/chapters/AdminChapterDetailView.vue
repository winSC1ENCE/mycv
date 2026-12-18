<template>
  <AdminPage :title="t('adminChapters.title')">
    <p>{{ t("adminUi.stub") }}</p>
  </AdminPage>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import { registerChapterLocales } from "./registerLocales";

const { t } = useI18n();
registerChapterLocales();
</script>
