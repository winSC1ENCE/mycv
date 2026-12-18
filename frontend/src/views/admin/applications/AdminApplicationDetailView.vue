<template>
  <AdminPage :title="heading">
    <template #actions>
      <RouterLink class="btn ghost" :to="{ name: 'admin-applications' }">
        <span aria-hidden="true">&lsaquo;</span>
        <span>{{ t("adminApplicationDetail.back") }}</span>
      </RouterLink>
    </template>

    <p v-if="loading" role="status">{{ t("adminApplicationDetail.loading") }}</p>
    <p v-else-if="failed" class="error" role="alert">
      {{ t(notFound ? "adminApplicationDetail.notFound" : "adminApplicationDetail.loadError") }}
      <RouterLink :to="{ name: 'admin-applications' }">
        <span>{{ t("adminApplicationDetail.toList") }}</span>
      </RouterLink>
    </p>

    <div v-else class="detail">
      <AdminCard :title="t('adminApplicationDetail.basics')">
        <div class="row3">
          <div class="field" :class="{ invalid: companyInvalid }">
            <label for="app-company">
              {{ t("adminApplicationDetail.company") }}
              <span class="req" aria-hidden="true">*</span>
            </label>
            <input
              id="app-company"
              v-model="form.name"
              required
              aria-required="true"
              :aria-invalid="companyInvalid"
              aria-describedby="app-company-err"
              maxlength="200"
              @blur="touched = true"
            />
            <span id="app-company-err" class="error" aria-live="polite">{{
              companyInvalid ? t("adminApplicationDetail.required") : ""
            }}</span>
          </div>
          <div class="field">
            <label for="app-ref">{{ t("adminApplicationDetail.position") }}</label>
            <input
              id="app-ref"
              v-model="form.letter_reference"
              :placeholder="t('adminApplicationDetail.positionHint')"
            />
          </div>
          <div class="field">
            <label for="app-ver">{{ t("adminApplicationDetail.version") }}</label>
            <input id="app-ver" v-model="form.version" placeholder="v1.0.0" />
          </div>
        </div>
        <div class="field">
          <span class="lbl">{{ t("adminApplicationDetail.status") }}</span>
          <SegControl
            v-model="form.status"
            :options="statusOptions"
            :aria-label="t('adminApplicationDetail.status')"
            data-testid="app-status"
          />
        </div>
        <SwitchToggle v-model="form.is_published" :label="t('adminApplicationDetail.published')" />
      </AdminCard>

      <ApplicationLinkCard
        :access-key="key"
        :can-create="!!form.name.trim()"
        :busy="keyBusy"
        @create="createLink"
        @copy="copyLink()"
        @toggle="toggleLink"
      />

      <ApplicationTextCard
        v-model:de="form.letter_content_de"
        v-model:en="form.letter_content"
        :title="t('adminApplicationDetail.letter')"
        doc="letter"
        :rows="10"
        :ctx="previewCtx"
        badge-key="reference"
        :badge-value="form.letter_reference"
      />

      <ApplicationTextCard
        v-model:de="form.content_de"
        v-model:en="form.content"
        :title="t('adminApplicationDetail.readme')"
        doc="readme"
        :rows="8"
        :ctx="previewCtx"
        badge-key="version"
        :badge-value="form.version"
      />

      <ApplicationPdfCard
        :name="form.name"
        :texts="form"
        :can-export="!!form.name.trim()"
        :ensure-saved="ensureSaved"
      />

      <p v-if="saveError" class="error" role="alert">{{ saveError }}</p>

      <div class="foot">
        <RouterLink class="btn" :to="{ name: 'admin-applications' }">
          <span>{{ t("adminApplicationDetail.done") }}</span>
        </RouterLink>
        <button
          v-if="appId !== null"
          class="btn danger"
          type="button"
          data-testid="app-delete"
          @click="remove"
        >
          {{ t("adminApplicationDetail.delete") }}
        </button>
      </div>
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  createApplication,
  createKey,
  deleteApplication,
  getApplication,
  getKey,
  getPersonId,
  patchApplication,
  setKeyActive,
  type Application,
  type ApplicationKey,
  type ApplicationWrite,
} from "@/api/admin/applications";
import type { ReadmeContext } from "@/utils/readme";
import ApplicationLinkCard from "./ApplicationLinkCard.vue";
import ApplicationPdfCard from "./ApplicationPdfCard.vue";
import ApplicationTextCard from "./ApplicationTextCard.vue";
import { registerLocales } from "./registerLocales";
import { APPLICATION_STATUSES, type ApplicationStatus } from "./status";

interface Form {
  name: string;
  status: ApplicationStatus;
  letter_reference: string;
  version: string;
  content: string;
  content_de: string;
  letter_content: string;
  letter_content_de: string;
  access_key: number | null;
  is_published: boolean;
}

const { t } = useI18n();
registerLocales();
const route = useRoute();
const router = useRouter();
const undoToast = useUndoToast();

const form = reactive<Form>(blank());
const appId = ref<number | null>(null);
const key = ref<ApplicationKey | null>(null);
const loading = ref(true);
const failed = ref(false);
const notFound = ref(false);
const touched = ref(false);
const keyBusy = ref(false);
const saveError = ref("");
let hydrating = false;

function blank(): Form {
  return {
    name: "",
    status: "draft",
    letter_reference: "",
    version: "v1.0.0",
    content: "",
    content_de: "",
    letter_content: "",
    letter_content_de: "",
    access_key: null,
    is_published: true,
  };
}

function toForm(a: Application): Form {
  return {
    name: a.name,
    status: a.status ?? "draft",
    letter_reference: a.letter_reference ?? "",
    version: a.version ?? "",
    content: a.content ?? "",
    content_de: a.content_de ?? "",
    letter_content: a.letter_content ?? "",
    letter_content_de: a.letter_content_de ?? "",
    access_key: a.access_key ?? null,
    is_published: a.is_published !== false,
  };
}

const heading = computed(() =>
  form.name.trim() ? form.name : t("adminApplicationDetail.newTitle"),
);
const statusOptions = computed(() =>
  APPLICATION_STATUSES.map((value) => ({
    value,
    label: t(`adminApplicationDetail.statuses.${value}`),
  })),
);
const companyInvalid = computed(() => touched.value && !form.name.trim());

const previewCtx = computed<ReadmeContext>(() => ({
  accessUrl: key.value ? `${window.location.origin}/?key=${key.value.token}` : "",
  expiresAt: key.value ? formatDateTime(key.value.expires_at) : "",
  version: form.version,
  updated: formatDate(new Date()),
}));

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function formatDate(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function loadKey(id: number | null): Promise<void> {
  key.value = null;
  if (id === null) return;
  try {
    key.value = await getKey(id);
  } catch {
    saveError.value = t("adminApplicationDetail.linkLoadError");
  }
}

async function load(): Promise<void> {
  const raw = route.params.id;
  hydrating = true;
  loading.value = true;
  failed.value = false;
  notFound.value = false;
  try {
    if (raw === "neu") {
      appId.value = null;
      Object.assign(form, blank());
      key.value = null;
    } else {
      const id = Number(raw);
      if (!Number.isInteger(id)) {
        notFound.value = true;
        throw new Error("bad id");
      }
      let app: Application;
      try {
        app = await getApplication(id);
      } catch (err) {
        notFound.value = (err as { response?: { status?: number } }).response?.status === 404;
        throw err;
      }
      appId.value = app.id;
      Object.assign(form, toForm(app));
      await loadKey(app.access_key ?? null);
    }
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
    // let the deep watcher see the hydration first, then listen again
    void Promise.resolve().then(() => {
      hydrating = false;
    });
  }
}

const autosave = useAutosave<Form>(
  async (value) => {
    saveError.value = "";
    try {
      if (appId.value === null) {
        const created = await createApplication(value as ApplicationWrite);
        appId.value = created.id;
        await router.replace({ name: "admin-application", params: { id: created.id } });
      } else {
        await patchApplication(appId.value, value as ApplicationWrite);
      }
    } catch (err) {
      saveError.value = t("adminApplicationDetail.saveError");
      throw err;
    }
  },
  { onReload: () => void load() },
);

watch(
  form,
  (value) => {
    if (hydrating || loading.value || failed.value) return;
    if (!value.name.trim()) return; // company is required; the inline error shows it
    autosave.schedule({ ...value });
  },
  { deep: true },
);

watch(
  () => route.params.id,
  (id) => {
    if (appId.value !== null && String(appId.value) === String(id)) return;
    void load();
  },
);

/** Flush pending edits (creating the record first if needed); returns the id or null. */
async function ensureSaved(): Promise<number | null> {
  if (!form.name.trim()) return null;
  if (appId.value === null) autosave.schedule({ ...form });
  await autosave.flush();
  return appId.value;
}

async function createLink(days: number): Promise<void> {
  if (!form.name.trim()) return;
  keyBusy.value = true;
  try {
    const id = await ensureSaved();
    if (id === null) return;
    const person = await getPersonId();
    const created = await createKey(person, form.name.trim(), days);
    key.value = created;
    form.access_key = created.id;
    await autosave.flush();
    await copyLink(t("adminApplicationDetail.linkCreated"));
  } catch {
    saveError.value = t("adminApplicationDetail.linkCreateError");
  } finally {
    keyBusy.value = false;
  }
}

async function copyLink(doneLabel?: string): Promise<void> {
  if (!key.value) return;
  const label = typeof doneLabel === "string" ? doneLabel : t("adminApplicationDetail.linkCopied");
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/?key=${key.value.token}`);
    undoToast.notify(label);
  } catch {
    undoToast.notify(t("adminApplicationDetail.linkCopyError"));
  }
}

async function toggleLink(active: boolean): Promise<void> {
  if (!key.value) return;
  try {
    key.value = await setKeyActive(key.value.id, active);
    undoToast.notify(
      t(active ? "adminApplicationDetail.linkEnabled" : "adminApplicationDetail.linkDisabled"),
    );
  } catch {
    saveError.value = t("adminApplicationDetail.saveError");
  }
}

async function remove(): Promise<void> {
  const id = appId.value;
  if (id === null) return;
  const snapshot: Form = { ...form };
  autosave.cancel();
  try {
    await deleteApplication(id);
  } catch {
    saveError.value = t("adminApplicationDetail.saveError");
    return;
  }
  appId.value = null;
  const hadKey = snapshot.access_key !== null;
  undoToast.show(
    t(hadKey ? "adminApplicationDetail.deletedKeep" : "adminApplicationDetail.deleted", {
      name: snapshot.name,
    }),
    async () => {
      try {
        const restored = await createApplication(snapshot as ApplicationWrite);
        await router.push({ name: "admin-application", params: { id: restored.id } });
      } catch {
        undoToast.notify(t("adminApplicationDetail.restoreError"));
      }
    },
  );
  await router.push({ name: "admin-applications" });
}

void load();
</script>

<style scoped>
.detail {
  display: grid;
  gap: 16px;
}
.foot {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
</style>
