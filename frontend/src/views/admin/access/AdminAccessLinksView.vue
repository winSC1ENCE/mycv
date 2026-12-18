<template>
  <AdminPage :title="t('adminAccess.title')" :kicker="t('adminAccess.kicker')">
    <p class="acc-intro">{{ t("adminAccess.intro") }}</p>

    <AdminCard :title="t('adminAccess.create.title')">
      <form novalidate @submit.prevent="create">
        <div class="field" :class="{ invalid: showError }">
          <label for="acc-label">
            {{ t("adminAccess.create.label") }} <span class="req" aria-hidden="true">*</span>
          </label>
          <input
            id="acc-label"
            v-model="label"
            type="text"
            maxlength="120"
            required
            aria-required="true"
            aria-describedby="acc-label-err"
            :aria-invalid="showError"
            :placeholder="t('adminAccess.create.placeholder')"
            data-testid="access-label"
            @input="touched = false"
            @blur="touched = true"
          />
          <span id="acc-label-err" class="error" aria-live="polite">{{
            showError ? t("adminAccess.create.required") : ""
          }}</span>
        </div>
        <div class="field">
          <span id="acc-days-l" class="lbl">{{ t("adminAccess.create.duration") }}</span>
          <SegControl
            v-model="days"
            :options="dayOptions"
            :aria-label="t('adminAccess.create.duration')"
          />
        </div>
        <button
          class="btn pri"
          type="submit"
          data-testid="access-create"
          :disabled="!canCreate || creating"
        >
          {{ t("adminAccess.create.submit") }}
        </button>
        <p v-if="createError" class="acc-error" role="alert">{{ createError }}</p>
        <div v-if="lastLink" class="field acc-last">
          <label for="acc-last">{{ t("adminAccess.create.newLink") }}</label>
          <input id="acc-last" type="text" readonly :value="lastLink" @focus="selectAll" />
        </div>
      </form>
    </AdminCard>

    <AdminCard :title="t('adminAccess.list.title')">
      <p v-if="loading" role="status">{{ t("adminAccess.list.loading") }}</p>
      <div v-else-if="loadFailed" role="alert">
        <p>{{ t("adminAccess.list.loadFailed") }}</p>
        <button class="btn" type="button" @click="load">{{ t("adminAccess.list.retry") }}</button>
      </div>
      <p v-else-if="keys.length === 0" class="empty">{{ t("adminAccess.list.empty") }}</p>
      <div v-else class="list" data-testid="access-list">
        <div
          v-for="key in keys"
          :key="key.id"
          class="row acc-row"
          :class="{ off: statusOf(key) !== 'active' }"
          :style="{ '--lane': statusOf(key) === 'active' ? 'var(--accent)' : 'var(--line)' }"
          data-testid="access-row"
        >
          <div class="main acc-main">
            <b>{{ key.label || t("adminAccess.list.noName") }}</b>
            <span class="meta">
              {{ t("adminAccess.list.until", { date: formatDate(key.expires_at) }) }}
              <span class="badge" :class="{ muted: statusOf(key) !== 'active' }">{{
                t(`adminAccess.status.${statusOf(key)}`)
              }}</span>
              <RouterLink
                v-if="applications[key.id]"
                class="badge acc-app"
                :to="`/admin/bewerbungen/${applications[key.id]?.id}`"
                data-testid="access-application"
              >
                {{ t("adminAccess.list.application") }}: {{ applications[key.id]?.name }}
              </RouterLink>
            </span>
          </div>
          <div class="acts acc-acts">
            <button
              class="btn ghost"
              type="button"
              data-testid="access-copy"
              :aria-label="t('adminAccess.list.copy', { name: nameOf(key) })"
              @click="copyLink(key)"
            >
              <svg
                class="icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <rect x="9" y="9" width="11" height="11" rx="2" />
                <path d="M5 15V5a2 2 0 0 1 2-2h8" />
              </svg>
            </button>
            <SwitchToggle
              :model-value="key.is_active"
              data-testid="access-active"
              @update:model-value="(v: boolean) => setActive(key, v)"
            >
              <span class="sr-only">{{ t("adminAccess.list.active", { name: nameOf(key) }) }}</span>
            </SwitchToggle>
            <button
              v-if="statusOf(key) !== 'active'"
              class="btn ghost del"
              type="button"
              data-testid="access-delete"
              :aria-label="t('adminAccess.list.delete', { name: nameOf(key) })"
              @click="remove(key)"
            >
              &times;
            </button>
          </div>
        </div>
      </div>
      <p v-if="actionError" class="acc-error" role="alert">{{ actionError }}</p>
    </AdminCard>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useUndoToast } from "@/composables/useUndoToast";
import { accessApi, accessLinkUrl, type LinkedApplications } from "@/api/admin/access";
import type { AccessKey } from "@/api/types";
import { registerLocales } from "./registerLocales";

const { t, locale } = useI18n();
registerLocales();
const undoToast = useUndoToast();

const DAY_MS = 86_400_000;
const keys = ref<AccessKey[]>([]);
const applications = ref<LinkedApplications>({});
const loading = ref(true);
const loadFailed = ref(false);
const label = ref("");
const touched = ref(false);
const days = ref(30);
const creating = ref(false);
const createError = ref("");
const actionError = ref("");
const lastLink = ref("");
let personId = 0;

const dayOptions = computed(() =>
  [7, 30, 90].map((n) => ({ value: n, label: t("adminAccess.create.durationDays", { n }) })),
);
const canCreate = computed(() => label.value.trim() !== "");
const showError = computed(() => touched.value && !canCreate.value);

function statusOf(key: AccessKey): "active" | "expired" | "revoked" {
  if (!key.is_active) return "revoked";
  if (new Date(key.expires_at).getTime() <= Date.now()) return "expired";
  return "active";
}

function nameOf(key: AccessKey): string {
  return key.label || t("adminAccess.list.noName");
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale.value === "de" ? "de-CH" : "en-GB");
}

function selectAll(e: FocusEvent): void {
  (e.target as HTMLInputElement).select();
}

async function load(): Promise<void> {
  loading.value = true;
  loadFailed.value = false;
  try {
    const [id, list, apps] = await Promise.all([
      accessApi.personId(),
      accessApi.list(),
      accessApi.linkedApplications().catch((): LinkedApplications => ({})),
    ]);
    personId = id;
    keys.value = list;
    applications.value = apps;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(load);

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function create(): Promise<void> {
  touched.value = true;
  if (!canCreate.value || creating.value) return;
  creating.value = true;
  createError.value = "";
  try {
    const key = await accessApi.create({
      person: personId,
      label: label.value.trim(),
      expires_at: new Date(Date.now() + days.value * DAY_MS).toISOString(),
      is_active: true,
    });
    keys.value = [key, ...keys.value];
    lastLink.value = accessLinkUrl(key.token);
    label.value = "";
    touched.value = false;
    const copied = await writeClipboard(lastLink.value);
    undoToast.notify(t(copied ? "adminAccess.create.created" : "adminAccess.create.createdNoCopy"));
  } catch {
    createError.value = t("adminAccess.create.failed");
  } finally {
    creating.value = false;
  }
}

async function copyLink(key: AccessKey): Promise<void> {
  const ok = await writeClipboard(accessLinkUrl(key.token));
  undoToast.notify(t(ok ? "adminAccess.list.copied" : "adminAccess.list.copyFailed"));
}

async function setActive(key: AccessKey, value: boolean): Promise<void> {
  actionError.value = "";
  const before = key.is_active;
  key.is_active = value;
  try {
    await accessApi.setActive(key.id, value);
    undoToast.notify(t(value ? "adminAccess.list.activated" : "adminAccess.list.blocked"));
  } catch {
    key.is_active = before;
    actionError.value = t("adminAccess.list.toggleFailed");
  }
}

async function remove(key: AccessKey): Promise<void> {
  actionError.value = "";
  const index = keys.value.findIndex((k) => k.id === key.id);
  const snapshot = { ...key };
  try {
    await accessApi.remove(key.id);
  } catch {
    actionError.value = t("adminAccess.list.deleteFailed");
    return;
  }
  keys.value = keys.value.filter((k) => k.id !== key.id);
  undoToast.show(t("adminAccess.list.deleted", { name: nameOf(snapshot) }), async () => {
    const restored = await accessApi.create({
      person: snapshot.person,
      label: snapshot.label ?? "",
      expires_at: snapshot.expires_at,
      is_active: snapshot.is_active ?? false,
    });
    const next = [...keys.value];
    next.splice(Math.min(Math.max(index, 0), next.length), 0, restored);
    keys.value = next;
  });
}
</script>

<style scoped>
.acc-intro {
  margin: 0 0 14px;
  color: var(--muted);
  font-size: 0.9rem;
}
.acc-error {
  color: var(--err);
  font-size: 0.9rem;
}
.acc-last {
  margin-top: 12px;
}
.acc-row {
  grid-template-columns: 1fr;
  padding: 8px 12px 8px 16px;
}
.acc-row.off .acc-main b {
  opacity: 0.7;
}
.acc-acts {
  justify-content: flex-end;
  align-items: center;
  flex-wrap: wrap;
}
.acc-app {
  text-decoration: none;
}
.acc-row .acc-main b {
  white-space: normal;
}
@media (min-width: 720px) {
  .acc-row {
    grid-template-columns: 1fr auto;
  }
}
</style>
