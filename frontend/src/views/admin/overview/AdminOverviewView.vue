<template>
  <AdminPage :title="t('adminOverview.title')" :kicker="t('adminOverview.kicker')">
    <template #actions>
      <RouterLink class="btn pri" :to="{ name: 'admin-chapters' }" data-testid="new-chapter">
        {{ t("adminOverview.content.newChapter") }}
      </RouterLink>
    </template>

    <p v-if="loading" class="radio-hint" role="status">{{ t("adminOverview.loading") }}</p>
    <div v-else-if="loadError" class="notice-box" role="alert" data-testid="load-error">
      <span>{{ t("adminOverview.loadFailed") }}</span>
      <button type="button" class="btn" @click="load">{{ t("adminOverview.retry") }}</button>
    </div>

    <template v-else>
      <div class="grid two">
        <AdminCard :title="t('adminOverview.open.title')">
          <div data-testid="open-points">
            <NoticeItem
              v-for="n in notices"
              :key="n.key"
              :title="n.title"
              :text="n.text"
              :to="n.to"
              :action-label="n.action"
              :data-testid="`notice-${n.key}`"
            />
            <NoticeItem
              v-if="!notices.length"
              ok
              :title="t('adminOverview.open.allDone')"
              :text="t('adminOverview.open.allDoneText')"
              data-testid="notice-ok"
            />
          </div>
        </AdminCard>

        <AdminCard :title="t('adminOverview.content.title')">
          <div class="counts" data-testid="counts">
            <RouterLink
              v-for="c in counts"
              :key="c.key"
              class="btn count"
              :to="c.to"
              :data-testid="`count-${c.key}`"
            >
              <span>{{ c.label }}</span>
              <b>{{ c.value }}</b>
            </RouterLink>
          </div>
        </AdminCard>

        <AdminCard :title="t('adminOverview.export.title')">
          <p class="muted">{{ t("adminOverview.export.hint") }}</p>
          <p class="muted" data-testid="export-defaults">{{ defaultsText }}</p>
          <div class="actions" role="group" :aria-label="t('adminOverview.export.title')">
            <button
              type="button"
              class="btn"
              :disabled="busy"
              data-testid="cv-de"
              @click="exportCv('de')"
            >
              {{ t("adminOverview.export.cvDe") }}
            </button>
            <button
              type="button"
              class="btn"
              :disabled="busy"
              data-testid="cv-en"
              @click="exportCv('en')"
            >
              {{ t("adminOverview.export.cvEn") }}
            </button>
            <button
              type="button"
              class="btn"
              :disabled="busy"
              data-testid="certs-de"
              @click="exportCerts('de')"
            >
              {{ t("adminOverview.export.certsDe") }}
            </button>
            <button
              type="button"
              class="btn"
              :disabled="busy"
              data-testid="certs-en"
              @click="exportCerts('en')"
            >
              {{ t("adminOverview.export.certsEn") }}
            </button>
            <button
              type="button"
              class="btn ghost"
              :disabled="busy"
              data-testid="preview-de"
              @click="previewCv('de')"
            >
              {{ t("adminOverview.export.previewDe") }}
            </button>
            <button
              type="button"
              class="btn ghost"
              :disabled="busy"
              data-testid="preview-en"
              @click="previewCv('en')"
            >
              {{ t("adminOverview.export.previewEn") }}
            </button>
          </div>
          <p v-if="busy" class="muted" role="status">{{ t("adminOverview.export.busy") }}</p>
          <p v-if="exportError" class="error-text" role="alert" data-testid="export-error">
            {{ exportError }}
          </p>
          <RouterLink class="more" :to="{ name: 'admin-design' }">
            {{ t("adminOverview.export.designPage") }}
          </RouterLink>
        </AdminCard>

        <AdminCard :title="t('adminOverview.links.title')">
          <nav class="counts" :aria-label="t('adminOverview.links.title')" data-testid="page-links">
            <RouterLink
              v-for="p in pages"
              :key="p.name"
              class="btn count"
              :to="{ name: p.name }"
              :data-testid="`link-${p.name}`"
            >
              {{ t(`adminShell.nav.${p.nav}`) }}
            </RouterLink>
            <RouterLink class="btn ghost count" to="/">
              {{ t("adminOverview.links.back") }}
            </RouterLink>
          </nav>
        </AdminCard>
      </div>

      <AdminCard
        v-if="orphans.length"
        :title="t('adminOverview.orphans.title')"
        data-testid="orphans"
        class="orphans"
      >
        <p class="muted">{{ t("adminOverview.orphans.hint") }}</p>
        <div v-for="c in orphans" :key="c.id" class="orphan-row">
          <b>{{ certName(c) }}</b>
          <label class="sr-only" :for="`orphan-${c.id}`">
            {{ t("adminOverview.orphans.chapterFor", { name: certName(c) }) }}
          </label>
          <select
            :id="`orphan-${c.id}`"
            :data-testid="`orphan-${c.id}`"
            :value="''"
            @change="assign(c, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ t("adminOverview.orphans.choose") }}</option>
            <option v-for="ch in chapters" :key="ch.id" :value="String(ch.id)">
              {{ chapterName(ch) }}
            </option>
          </select>
        </div>
        <p v-if="assignError" class="error-text" role="alert">{{ assignError }}</p>
      </AdminCard>
    </template>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, type RouteLocationRaw } from "vue-router";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import NoticeItem from "@/components/admin/ui/NoticeItem.vue";
import { cvApi, type PdfChoice, type PdfOptions } from "@/api/admin";
import { overviewApi, type OverviewCertificate, type OverviewChapter } from "@/api/admin/overview";
import type { AccessKey, Readme, Technology } from "@/api/types";
import { useUndoToast } from "@/composables/useUndoToast";
import { downloadBlob } from "@/utils/downloadBlob";
import { registerLocales } from "./registerLocales";
import {
  isDeadKey,
  isLiveKey,
  missingDe,
  missingEn,
  withoutFile,
  withoutLetter,
} from "./overviewLogic";

const { t, locale } = useI18n();
registerLocales();
const undoToast = useUndoToast();

const loading = ref(true);
const loadError = ref(false);
const chapters = ref<OverviewChapter[]>([]);
const technologies = ref<Technology[]>([]);
const applications = ref<Readme[]>([]);
const certificates = ref<OverviewCertificate[]>([]);
const orphans = ref<OverviewCertificate[]>([]);
const keys = ref<AccessKey[]>([]);
const options = ref<PdfOptions | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    const [ch, te, ap, ce, or, ke] = await Promise.all([
      overviewApi.chapters(),
      overviewApi.technologies(),
      overviewApi.applications(),
      overviewApi.certificates(),
      overviewApi.orphanCertificates(),
      overviewApi.accessKeys(),
    ]);
    chapters.value = ch;
    technologies.value = te;
    applications.value = ap;
    certificates.value = ce;
    orphans.value = or;
    keys.value = ke;
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
  // The export card works with server defaults when the options cannot be read.
  try {
    options.value = await cvApi.pdfOptions();
  } catch {
    options.value = null;
  }
}
onMounted(load);

const radioCount = computed(() => technologies.value.filter((x) => x.show_in_radio).length);

interface Notice {
  key: string;
  title: string;
  text: string;
  action: string;
  to: RouteLocationRaw;
}

const notices = computed<Notice[]>(() => {
  const out: Notice[] = [];
  const o = "adminOverview.open.";
  const noEn = chapters.value.filter(missingEn);
  if (noEn.length) {
    out.push({
      key: "missing-en",
      title: t(`${o}missingEn`),
      text: t(`${o}missingEnText`, { n: noEn.length }, noEn.length),
      action: t(`${o}complete`),
      to: { name: "admin-chapter", params: { id: noEn[0].id } },
    });
  }
  const noDe = chapters.value.filter(missingDe);
  if (noDe.length) {
    out.push({
      key: "missing-de",
      title: t(`${o}missingDe`),
      text: t(`${o}missingDeText`, { n: noDe.length }, noDe.length),
      action: t(`${o}complete`),
      to: { name: "admin-chapter", params: { id: noDe[0].id } },
    });
  }
  if (radioCount.value === 0) {
    out.push({
      key: "radio-empty",
      title: t(`${o}radioEmpty`),
      text: t(`${o}radioEmptyText`),
      action: t(`${o}choose`),
      to: { name: "admin-stack" },
    });
  }
  const noLetter = applications.value.filter(withoutLetter);
  if (noLetter.length) {
    out.push({
      key: "no-letter",
      title: t(`${o}noLetter`),
      text: t(`${o}noLetterText`, { n: noLetter.length }, noLetter.length),
      action: t(`${o}write`),
      to: { name: "admin-application", params: { id: noLetter[0].id } },
    });
  }
  const noFile = certificates.value.filter(withoutFile);
  if (noFile.length) {
    out.push({
      key: "no-file",
      title: t(`${o}noFile`),
      text: t(`${o}noFileText`, { n: noFile.length }, noFile.length),
      action: t(`${o}upload`),
      to: { name: "admin-chapter", params: { id: noFile[0].chapter as number } },
    });
  }
  const dead = keys.value.filter((k) => isDeadKey(k));
  if (dead.length) {
    out.push({
      key: "dead-links",
      title: t(`${o}deadLinks`),
      text: t(`${o}deadLinksText`, { n: dead.length }, dead.length),
      action: t(`${o}review`),
      to: { name: "admin-access" },
    });
  }
  return out;
});

const counts = computed(() => [
  {
    key: "chapters",
    label: t("adminOverview.content.chapters"),
    value: chapters.value.length,
    to: { name: "admin-chapters" },
  },
  {
    key: "radio",
    label: t("adminOverview.content.inRadio"),
    value: radioCount.value,
    to: { name: "admin-stack" },
  },
  {
    key: "links",
    label: t("adminOverview.content.activeLinks"),
    value: keys.value.filter((k) => isLiveKey(k)).length,
    to: { name: "admin-access" },
  },
  {
    key: "applications",
    label: t("adminOverview.content.applications"),
    value: applications.value.length,
    to: { name: "admin-applications" },
  },
  {
    key: "certificates",
    label: t("adminOverview.content.certificates"),
    value: certificates.value.length,
    to: { name: "admin-chapters" },
  },
]);

const pages = [
  { name: "admin-chapters", nav: "chapters" },
  { name: "admin-stack", nav: "stack" },
  { name: "admin-person", nav: "person" },
  { name: "admin-design", nav: "design" },
  { name: "admin-applications", nav: "applications" },
  { name: "admin-media", nav: "media" },
  { name: "admin-legal", nav: "legal" },
  { name: "admin-access", nav: "access" },
];

// --- Export: always the person's PDF defaults (changed on the Design page) ---

const choice = computed<PdfChoice>(() => {
  const d = options.value?.person_default ?? { design: "a", variant: "onepager", palette: "" };
  return { ...d, palette: d.palette || options.value?.default_palette || "" };
});

const defaultsText = computed(() =>
  t("adminOverview.export.defaults", {
    variant: t(
      choice.value.variant === "full"
        ? "adminOverview.export.variantFull"
        : "adminOverview.export.variantOnepager",
    ),
    design: choice.value.design.toUpperCase(),
    palette: choice.value.palette || "-",
  }),
);

const busy = ref(false);
const exportError = ref<string | null>(null);

function failure(e: unknown, emptyMsg: string): string {
  const status = (e as { response?: { status?: number } }).response?.status;
  return status === 404 ? emptyMsg : t("adminOverview.export.failed");
}

async function run(fn: () => Promise<Blob>, filename: string, emptyMsg: string): Promise<void> {
  busy.value = true;
  exportError.value = null;
  try {
    downloadBlob(await fn(), filename);
  } catch (e) {
    exportError.value = failure(e, emptyMsg);
  } finally {
    busy.value = false;
  }
}

function exportCv(lang: "en" | "de"): Promise<void> {
  const { variant, design } = choice.value;
  return run(
    () => cvApi.pdf(lang, `${window.location.origin}/`, { ...choice.value }),
    `CV_${lang.toUpperCase()}${variant === "full" ? "_full" : ""}${design === "b" ? "_B" : ""}.pdf`,
    t("adminOverview.export.emptyCv"),
  );
}

function exportCerts(lang: "en" | "de"): Promise<void> {
  return run(
    () => cvApi.certificatesPdf(lang, `${window.location.origin}/`),
    `Certificates_${lang.toUpperCase()}.pdf`,
    t("adminOverview.export.emptyCerts"),
  );
}

/** Open the PDF inline in a new tab. The tab is opened first so the click still counts. */
async function previewCv(lang: "en" | "de"): Promise<void> {
  const tab = window.open("", "_blank");
  if (!tab) {
    exportError.value = t("adminOverview.export.popupBlocked");
    return;
  }
  busy.value = true;
  exportError.value = null;
  try {
    const blob = await cvApi.pdf(
      lang,
      `${window.location.origin}/`,
      { ...choice.value },
      undefined,
      true,
    );
    const url = URL.createObjectURL(blob);
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab.close();
    exportError.value = failure(e, t("adminOverview.export.emptyCv"));
  } finally {
    busy.value = false;
  }
}

// --- Certificates without chapter ---

const assignError = ref<string | null>(null);

function lang(): "de" | "en" {
  return locale.value === "de" ? "de" : "en";
}

function certName(c: OverviewCertificate): string {
  return (lang() === "de" ? c.name_de || c.name : c.name || c.name_de) || `#${c.id}`;
}

function chapterName(c: OverviewChapter): string {
  return (lang() === "de" ? c.title_de || c.title : c.title || c.title_de) || `#${c.id}`;
}

async function assign(c: OverviewCertificate, value: string): Promise<void> {
  if (!value) return;
  assignError.value = null;
  try {
    await overviewApi.assignCertificate(c.id, Number(value));
  } catch {
    assignError.value = t("adminOverview.orphans.assignFailed");
    return;
  }
  orphans.value = orphans.value.filter((x) => x.id !== c.id);
  certificates.value = certificates.value.map((x) =>
    x.id === c.id ? { ...x, chapter: Number(value) } : x,
  );
  undoToast.notify(t("adminOverview.orphans.assigned", { name: certName(c) }));
}
</script>

<style scoped>
.muted {
  margin: 0 0 12px;
  color: var(--muted);
}
.counts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}
.count {
  justify-content: space-between;
  text-decoration: none;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.more {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin-top: 8px;
  color: var(--accent-text);
  font-weight: 700;
}
.error-text {
  margin: 10px 0 0;
  color: var(--err);
}
.notice-box {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  color: var(--err);
}
.orphans {
  margin-top: 16px;
}
.orphan-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 18rem);
  gap: 10px;
  align-items: center;
  padding: 8px 0;
  border-top: 1px solid var(--line);
}
.orphan-row select {
  min-height: 44px;
  max-width: 100%;
}
@media (max-width: 600px) {
  .orphan-row {
    grid-template-columns: 1fr;
  }
}
</style>
