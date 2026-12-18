<template>
  <AdminPage :title="t('adminStack.title')" :kicker="t('adminStack.kicker')">
    <template #actions>
      <span class="badge" :class="{ warn: radioCount === 0 }" data-testid="radio-count">
        {{ t("adminStack.inRadioCount", { n: radioCount }) }}
      </span>
    </template>

    <p v-if="loading" class="empty" role="status">{{ t("adminStack.loading") }}</p>
    <div v-else-if="loadError" class="radio-hint warn" role="alert">
      {{ t("adminStack.loadError") }}
      <button type="button" class="btn" @click="load">{{ t("adminUi.saveStatus.reload") }}</button>
    </div>

    <div v-else class="stack-layout">
      <div class="stack-main">
        <div
          v-if="radioCount === 0"
          class="radio-hint warn"
          role="status"
          data-testid="radio-empty"
        >
          <b>{{ t("adminStack.emptyTitle") }}</b>
          {{ t("adminStack.emptyText") }}
        </div>

        <form class="bar" role="search" @submit.prevent="addTech">
          <label class="search">
            <span class="sr-only">{{ t("adminStack.search") }}</span>
            <input
              v-model="query"
              type="search"
              :placeholder="t('adminStack.searchPlaceholder')"
              data-testid="stack-search"
            />
          </label>
          <button type="submit" class="btn pri" data-testid="stack-add">
            + {{ t("adminStack.add") }}
          </button>
        </form>

        <datalist id="stack-categories">
          <option v-for="cat in categories" :key="cat" :value="cat" />
        </datalist>

        <SortableList
          v-if="visibleTechs.length"
          :items="visibleTechs"
          class="list"
          :disabled="query.trim() !== ''"
          @reorder="onReorder"
        >
          <template #item="{ item, onHandleKeydown }">
            <StackTechRow
              :item="item"
              :sortable="query.trim() === ''"
              :on-handle-keydown="onHandleKeydown"
              :save="saveTech"
              :reload="load"
              @change="onTechChange"
              @remove="removeTech"
            />
          </template>
        </SortableList>
        <div v-else class="empty" data-testid="stack-no-hits">
          {{ query.trim() ? t("adminStack.noHits", { name: query.trim() }) : t("adminStack.none") }}
        </div>

        <AdminCard :title="t('adminStack.languages')" class="lang-card">
          <SortableList :items="languages" class="list" @reorder="onLanguageReorder">
            <template #item="{ item, onHandleKeydown }">
              <StackLanguageRow
                :item="item"
                :on-handle-keydown="onHandleKeydown"
                :save="saveLanguage"
                :reload="load"
                @remove="removeLanguage"
              />
            </template>
          </SortableList>
          <p v-if="!languages.length" class="empty">{{ t("adminStack.noLanguages") }}</p>

          <form class="lang-new" @submit.prevent="addLanguage">
            <h3>{{ t("adminStack.addLanguage") }}</h3>
            <div class="lang-new__fields">
              <input
                v-model="newLang.name_de"
                type="text"
                maxlength="80"
                :placeholder="t('adminUi.langDe')"
                :aria-label="t('adminStack.langNameDe')"
                data-testid="new-lang-de"
              />
              <input
                v-model="newLang.name"
                type="text"
                maxlength="80"
                :placeholder="t('adminUi.langEn')"
                :aria-label="t('adminStack.langNameEn')"
                data-testid="new-lang-en"
              />
              <input
                :value="newLang.code"
                class="code"
                type="text"
                maxlength="3"
                :placeholder="t('adminStack.code')"
                :aria-label="t('adminStack.code')"
                data-testid="new-lang-code"
                @input="onNewCode"
              />
            </div>
            <SegControl
              v-model="newLang.cefr"
              :options="cefrOptions"
              :aria-label="t('adminStack.cefr')"
            />
            <button type="submit" class="btn" :disabled="!newLangValid" data-testid="new-lang-add">
              + {{ t("adminStack.addLanguage") }}
            </button>
            <p class="hint">{{ t("adminStack.addLanguageHint") }}</p>
          </form>
        </AdminCard>
      </div>

      <StackPreview :techs="techs" />
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SortableList from "@/components/admin/SortableList.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  CEFR_LEVELS,
  reassignTech,
  stackLanguageApi,
  stackTechApi,
  techUsage,
  type Cefr,
  type StackLanguage,
  type StackTech,
  type StackTechWrite,
} from "@/api/admin/stack";
import StackLanguageRow from "./StackLanguageRow.vue";
import StackPreview from "./StackPreview.vue";
import StackTechRow from "./StackTechRow.vue";
import {
  categoryOptions,
  filterTechs,
  isValidLanguage,
  nextOrder,
  normalizeCode,
  radioTechs,
} from "./stackLogic";
import { registerLocales } from "./registerLocales";

type TechFields = Pick<StackTechWrite, "name" | "category" | "level" | "show_in_radio">;
type LangFields = Pick<StackLanguage, "name" | "name_de" | "code" | "cefr">;

const { t } = useI18n();
registerLocales();
const undoToast = useUndoToast();

const techs = ref<StackTech[]>([]);
const languages = ref<StackLanguage[]>([]);
const usage = ref<Map<number, number[]>>(new Map());
const loading = ref(true);
const loadError = ref(false);
const query = ref("");
const newLang = reactive<LangFields>({ name: "", name_de: "", code: "", cefr: "B1" });
const cefrOptions = CEFR_LEVELS.map((value) => ({ value, label: value }));

const radioCount = computed(() => radioTechs(techs.value).length);
const visibleTechs = computed(() => filterTechs(techs.value, query.value));
const categories = computed(() => categoryOptions(techs.value));
const newLangValid = computed(() => isValidLanguage(newLang.name, newLang.code));

const orderSave = useAutosave<number[]>((ids) => stackTechApi.reorder(ids), { onReload: load });
const langOrderSave = useAutosave<number[]>(
  async (ids) => {
    const saved = await stackLanguageApi.reorder(ids);
    for (const record of saved) patchLanguage(record.id, { updated_at: record.updated_at });
  },
  { onReload: load },
);

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    const [techList, langList] = await Promise.all([stackTechApi.list(), stackLanguageApi.list()]);
    techs.value = techList.map((tech) => ({ ...tech, category: tech.category ?? "" }));
    languages.value = langList;
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
  // The usage hint is optional: without it the delete toast just omits the count.
  try {
    usage.value = await techUsage();
  } catch {
    usage.value = new Map();
  }
}

onMounted(load);

function patchTech(id: number, fields: Partial<StackTech>): void {
  techs.value = techs.value.map((tech) => (tech.id === id ? { ...tech, ...fields } : tech));
}

function patchLanguage(id: number, fields: Partial<StackLanguage>): void {
  languages.value = languages.value.map((lang) => (lang.id === id ? { ...lang, ...fields } : lang));
}

function onTechChange(id: number, fields: TechFields): void {
  patchTech(id, fields);
}

function saveTech(id: number, fields: TechFields): Promise<unknown> {
  return stackTechApi.update(id, fields);
}

async function saveLanguage(id: number, fields: LangFields): Promise<void> {
  const current = languages.value.find((lang) => lang.id === id);
  const saved = await stackLanguageApi.update(id, {
    ...fields,
    expected_updated_at: current?.updated_at,
  });
  patchLanguage(id, { updated_at: saved.updated_at });
}

async function addTech(): Promise<void> {
  const name = query.value.trim() || t("adminStack.newTech");
  try {
    const created = await stackTechApi.create({
      name,
      category: "",
      level: 3,
      show_in_radio: true,
      order: nextOrder(techs.value),
    });
    techs.value = [...techs.value, { ...created, category: created.category ?? "" }];
    query.value = "";
    undoToast.notify(t("adminStack.added", { name }));
  } catch {
    undoToast.notify(t("adminStack.addFailed"));
  }
}

function onReorder(ids: number[]): void {
  const byId = new Map(techs.value.map((tech) => [tech.id, tech]));
  techs.value = ids.flatMap((id, order) => {
    const tech = byId.get(id);
    return tech ? [{ ...tech, order }] : [];
  });
  orderSave.schedule(ids);
}

async function removeTech(tech: StackTech): Promise<void> {
  const chapterIds = usage.value.get(tech.id) ?? [];
  try {
    await stackTechApi.destroy(tech.id);
  } catch {
    undoToast.notify(t("adminStack.deleteFailed"));
    return;
  }
  techs.value = techs.value.filter((item) => item.id !== tech.id);
  const text = chapterIds.length
    ? t("adminStack.deletedUsed", { name: tech.name, n: chapterIds.length })
    : t("adminStack.deleted", { name: tech.name });
  undoToast.show(text, async () => {
    const created = await stackTechApi.create({
      name: tech.name,
      category: tech.category,
      level: tech.level,
      show_in_radio: tech.show_in_radio,
      order: tech.order,
    });
    if (chapterIds.length) await reassignTech(chapterIds, created.id);
    techs.value = [...techs.value, { ...created, category: created.category ?? "" }].sort(
      (a, b) => a.order - b.order,
    );
    usage.value = new Map(usage.value).set(created.id, chapterIds);
  });
}

function onNewCode(e: Event): void {
  const input = e.target as HTMLInputElement;
  newLang.code = normalizeCode(input.value);
  input.value = newLang.code;
}

async function addLanguage(): Promise<void> {
  if (!newLangValid.value) return;
  try {
    const created = await stackLanguageApi.create({
      name: newLang.name.trim(),
      name_de: newLang.name_de.trim(),
      code: newLang.code,
      cefr: newLang.cefr as Cefr,
      order: nextOrder(languages.value),
    });
    languages.value = [...languages.value, created];
    newLang.name = "";
    newLang.name_de = "";
    newLang.code = "";
    newLang.cefr = "B1";
  } catch {
    undoToast.notify(t("adminStack.addFailed"));
  }
}

function onLanguageReorder(ids: number[]): void {
  const byId = new Map(languages.value.map((lang) => [lang.id, lang]));
  languages.value = ids.flatMap((id, order) => {
    const lang = byId.get(id);
    return lang ? [{ ...lang, order }] : [];
  });
  langOrderSave.schedule(ids);
}

async function removeLanguage(lang: StackLanguage): Promise<void> {
  try {
    await stackLanguageApi.destroy(lang.id);
  } catch {
    undoToast.notify(t("adminStack.deleteFailed"));
    return;
  }
  languages.value = languages.value.filter((item) => item.id !== lang.id);
  undoToast.show(
    t("adminStack.deleted", { name: lang.name_de || lang.name || t("adminStack.language") }),
    async () => {
      const created = await stackLanguageApi.create({
        name: lang.name,
        name_de: lang.name_de,
        code: lang.code,
        cefr: lang.cefr,
        order: lang.order,
      });
      languages.value = [...languages.value, created].sort((a, b) => a.order - b.order);
    },
  );
}
</script>

<style scoped>
.stack-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 18px;
  align-items: start;
}
.stack-main {
  min-width: 0;
  display: grid;
  gap: 14px;
}
.bar {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.radio-hint b {
  display: block;
}
.lang-card {
  margin-top: 6px;
}
.lang-new {
  display: grid;
  gap: 10px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.lang-new h3 {
  margin: 0;
  font-size: 0.95rem;
}
.lang-new__fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 72px;
  gap: 8px;
}
.lang-new__fields input {
  min-width: 0;
  height: 44px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--bg);
}
.code {
  text-transform: uppercase;
  text-align: center;
}
.lang-new .btn {
  justify-self: start;
}
.hint {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}
@media (max-width: 900px) {
  .stack-layout {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 720px) {
  .lang-new__fields {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .lang-new__fields .code {
    grid-column: 1 / -1;
  }
  .lang-new .btn {
    justify-self: stretch;
  }
}
</style>
