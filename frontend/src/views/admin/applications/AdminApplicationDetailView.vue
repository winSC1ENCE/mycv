<template>
  <AdminPage :title="t('adminApplicationDetail.title')">
    <p>{{ t("adminUi.stub") }}</p>
  </AdminPage>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import { registerLocales } from "./registerLocales";

const { t } = useI18n();
registerLocales();
</script>
