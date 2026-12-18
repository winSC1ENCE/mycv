<template>
  <AdminPage :title="t('adminLegal.title')" :kicker="t('adminLegal.kicker')">
    <p v-if="loading" role="status">{{ t("adminLegal.loading") }}</p>
    <div v-else-if="loadFailed" class="empty" role="alert">
      <p>{{ t("adminLegal.loadFailed") }}</p>
      <button class="btn" type="button" @click="load">{{ t("adminLegal.retry") }}</button>
    </div>
    <template v-else>
      <AdminCard :title="t('adminLegal.imprint.title')">
        <BiTextField
          v-model:de="imprint.imprint_de"
          v-model:en="imprint.imprint"
          :label="t('adminLegal.imprint.label')"
          multiline
          :rows="6"
          :limit="IMPRINT_LIMIT"
          :hint="t('adminLegal.imprint.hint')"
        />
      </AdminCard>

      <AdminCard :title="t('adminLegal.privacy.title')">
        <p class="legal-intro">{{ t("adminLegal.privacy.intro") }}</p>
        <p v-if="sections.length === 0" class="empty">{{ t("adminLegal.privacy.empty") }}</p>
        <SortableList v-else :items="sections" class="list" @reorder="onReorder">
          <template #item="{ item, onHandleKeydown }">
            <PrivacySectionItem
              :section="item"
              :on-handle-keydown="onHandleKeydown"
              @remove="removeSection"
              @reload="load"
            />
          </template>
        </SortableList>
        <p v-if="actionError" class="legal-error" role="alert">{{ actionError }}</p>
        <button class="btn pri" type="button" data-testid="legal-add" @click="addSection">
          {{ t("adminLegal.privacy.add") }}
        </button>
      </AdminCard>
    </template>
  </AdminPage>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import SortableList from "@/components/admin/SortableList.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  IMPRINT_LIMIT,
  legalApi,
  type ImprintRecord,
  type PrivacySection,
} from "@/api/admin/legal";
import PrivacySectionItem from "./PrivacySectionItem.vue";
import { registerLocales } from "./registerLocales";

const { t, locale } = useI18n();
registerLocales();
const undoToast = useUndoToast();

const loading = ref(true);
const loadFailed = ref(false);
const actionError = ref("");
const sections = ref<PrivacySection[]>([]);
const imprint = reactive<ImprintRecord>({ slug: "", imprint: "", imprint_de: "", updated_at: "" });
// Suppresses the autosave while the record is (re)loaded.
let imprintReady = false;

const imprintSave = useAutosave<{ imprint: string; imprint_de: string }>(
  async (value) => {
    const saved = await legalApi.saveImprint(imprint.slug, value, imprint.updated_at);
    imprint.updated_at = saved.updated_at;
  },
  { onReload: () => void load() },
);

watch(
  () => [imprint.imprint, imprint.imprint_de],
  () => {
    if (imprintReady)
      imprintSave.schedule({ imprint: imprint.imprint, imprint_de: imprint.imprint_de });
  },
);

async function load(): Promise<void> {
  loading.value = true;
  loadFailed.value = false;
  imprintReady = false;
  imprintSave.reset();
  try {
    const [record, list] = await Promise.all([legalApi.loadImprint(), legalApi.listSections()]);
    Object.assign(imprint, record);
    sections.value = list;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
    // Let the watcher of the assigned values run before autosave is armed.
    queueMicrotask(() => {
      imprintReady = true;
    });
  }
}

onMounted(load);

function randomKey(): string {
  return `section-${Math.random().toString(36).slice(2, 8)}`;
}

async function addSection(): Promise<void> {
  actionError.value = "";
  const order = sections.value.length;
  try {
    const created = await legalApi.createSection({
      key: randomKey(),
      title: "New section",
      title_de: "Neuer Abschnitt",
      body: "",
      body_de: "",
      order,
      is_visible: false,
    });
    sections.value = [...sections.value, created];
  } catch {
    actionError.value = t("adminLegal.errors.add");
  }
}

async function onReorder(ids: number[]): Promise<void> {
  actionError.value = "";
  const byId = new Map(sections.value.map((s) => [s.id, s]));
  const next = ids.map((id) => byId.get(id)).filter((s): s is PrivacySection => !!s);
  sections.value = next;
  try {
    const saved = await Promise.all(
      next.map((s, index) => legalApi.updateSection(s.id, { order: index })),
    );
    // Replace the rows so the items pick up the new version tokens.
    sections.value = next.map((s, index) => saved[index] ?? s);
  } catch {
    actionError.value = t("adminLegal.errors.reorder");
  }
}

function sectionName(s: PrivacySection): string {
  const primary = locale.value === "de" ? s.title_de : s.title;
  const other = locale.value === "de" ? s.title : s.title_de;
  return (primary ?? "").trim() || (other ?? "").trim() || t("adminLegal.privacy.untitled");
}

async function removeSection(snapshot: PrivacySection): Promise<void> {
  actionError.value = "";
  const index = sections.value.findIndex((s) => s.id === snapshot.id);
  try {
    await legalApi.deleteSection(snapshot.id);
  } catch {
    actionError.value = t("adminLegal.errors.remove");
    return;
  }
  sections.value = sections.value.filter((s) => s.id !== snapshot.id);
  undoToast.show(t("adminLegal.privacy.removed", { name: sectionName(snapshot) }), async () => {
    const restored = await legalApi.createSection({
      key: snapshot.key,
      title: snapshot.title,
      title_de: snapshot.title_de,
      body: snapshot.body,
      body_de: snapshot.body_de,
      order: snapshot.order,
      is_visible: snapshot.is_visible,
    });
    const next = [...sections.value];
    next.splice(Math.min(Math.max(index, 0), next.length), 0, restored);
    sections.value = next;
  });
}
</script>

<style scoped>
.legal-intro {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 0.9rem;
}
.legal-error {
  color: var(--err);
  font-size: 0.9rem;
}
.list {
  margin-bottom: 14px;
}
</style>
