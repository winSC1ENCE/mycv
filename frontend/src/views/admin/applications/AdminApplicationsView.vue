<template>
  <AdminPage :title="t('adminApplications.title')" :kicker="t('adminApplications.kicker')">
    <template #actions>
      <RouterLink
        class="btn pri"
        :to="{ name: 'admin-application', params: { id: 'neu' } }"
        data-testid="app-new"
      >
        {{ t("adminApplications.add") }}
      </RouterLink>
    </template>

    <p v-if="loading" role="status">{{ t("adminApplications.loading") }}</p>
    <p v-else-if="failed" class="error" role="alert">{{ t("adminApplications.loadError") }}</p>
    <div v-else-if="!rows.length" class="empty">{{ t("adminApplications.empty") }}</div>
    <div v-else class="list" data-testid="app-list">
      <div v-for="row in rows" :key="row.id" class="row app-row" data-testid="app-row">
        <RouterLink class="main" :to="{ name: 'admin-application', params: { id: row.id } }">
          <b>{{ row.name }}</b>
          <span class="meta">
            {{ row.position || t("adminApplications.noPosition") }}
            <span v-if="row.version" class="badge muted">{{ row.version }}</span>
            <span v-if="row.linkState === 'active'" class="badge">{{
              t("adminApplications.linkActive")
            }}</span>
            <span v-else-if="row.linkState === 'inactive'" class="badge muted">{{
              t("adminApplications.linkInactive")
            }}</span>
            <span v-else class="badge warn">{{ t("adminApplications.noLink") }}</span>
            <span v-if="row.noLetter" class="badge warn">{{
              t("adminApplications.noLetter")
            }}</span>
            <span v-if="row.noReadme" class="badge warn">{{
              t("adminApplications.noReadme")
            }}</span>
            <span v-if="row.missingEn" class="badge warn">{{
              t("adminApplications.missingEn")
            }}</span>
            <span v-if="!row.published" class="badge muted">{{
              t("adminApplications.unpublished")
            }}</span>
          </span>
        </RouterLink>
        <div class="acts">
          <RouterLink
            class="btn ghost"
            :to="{ name: 'admin-application', params: { id: row.id } }"
            :aria-label="t('adminApplications.open', { name: row.name })"
          >
            <span aria-hidden="true">&rsaquo;</span>
          </RouterLink>
        </div>
      </div>
    </div>
    <p class="radio-hint">{{ t("adminApplications.note") }}</p>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import {
  listApplications,
  listKeys,
  type Application,
  type ApplicationKey,
} from "@/api/admin/applications";
import { registerLocales } from "./registerLocales";

const { t } = useI18n();
registerLocales();

const apps = ref<Application[]>([]);
const keys = ref<ApplicationKey[]>([]);
const loading = ref(true);
const failed = ref(false);

const rows = computed(() =>
  [...apps.value]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const key = a.access_key == null ? undefined : keys.value.find((k) => k.id === a.access_key);
      const linkState: "none" | "active" | "inactive" = !key
        ? "none"
        : key.is_active && key.is_valid
          ? "active"
          : "inactive";
      const hasLetterDe = !!a.letter_content_de?.trim();
      const hasLetterEn = !!a.letter_content?.trim();
      const hasReadmeDe = !!a.content_de?.trim();
      const hasReadmeEn = !!a.content?.trim();
      return {
        id: a.id,
        name: a.name,
        position: a.letter_reference ?? "",
        version: a.version ?? "",
        published: a.is_published !== false,
        linkState,
        noLetter: !hasLetterDe && !hasLetterEn,
        noReadme: !hasReadmeDe && !hasReadmeEn,
        missingEn: (hasLetterDe && !hasLetterEn) || (hasReadmeDe && !hasReadmeEn),
      };
    }),
);

onMounted(async () => {
  try {
    [apps.value, keys.value] = await Promise.all([
      listApplications(),
      listKeys().catch(() => [] as ApplicationKey[]),
    ]);
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.app-row {
  grid-template-columns: minmax(0, 1fr) auto;
  padding-left: 18px;
}
.app-row .main b {
  white-space: normal;
}
</style>
