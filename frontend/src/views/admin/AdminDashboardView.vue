<template>
  <div class="admin-dashboard">
    <h1 class="admin-page__title">{{ $t("admin.nav.dashboard") }}</h1>

    <section class="dashboard-exports">
      <h2 class="dashboard-exports__title">{{ $t("admin.exports.title") }}</h2>
      <div class="dashboard-exports__row">
        <label class="dashboard-exports__label" for="pdf-variant">{{
          $t("admin.exports.variant")
        }}</label>
        <select id="pdf-variant" v-model="choice.variant" class="dashboard-exports__select">
          <option value="onepager">{{ $t("admin.exports.variantOnepager") }}</option>
          <option value="full">{{ $t("admin.exports.variantFull") }}</option>
        </select>
        <label class="dashboard-exports__label" for="pdf-design">{{
          $t("admin.exports.design")
        }}</label>
        <select
          id="pdf-design"
          v-model="choice.design"
          class="dashboard-exports__select"
          :disabled="choice.variant === 'full'"
        >
          <option value="a">{{ $t("admin.exports.designA") }}</option>
          <option value="b">{{ $t("admin.exports.designB") }}</option>
        </select>
        <label class="dashboard-exports__label" for="pdf-palette">{{
          $t("admin.exports.palette")
        }}</label>
        <select id="pdf-palette" v-model="choice.palette" class="dashboard-exports__select">
          <option v-for="name in options.palettes" :key="name" :value="name">{{ name }}</option>
        </select>
      </div>
      <fieldset
        v-if="choice.variant === 'full' && options.projects.length"
        class="dashboard-exports__projects"
      >
        <legend class="dashboard-exports__label">{{ $t("admin.exports.projects") }}</legend>
        <label v-for="pr in options.projects" :key="pr.slug" class="dashboard-exports__project">
          <input v-model="selectedProjects" type="checkbox" :value="pr.slug" />
          {{ pr.name }}
        </label>
      </fieldset>
      <div class="dashboard-exports__row">
        <span class="dashboard-exports__label">{{ $t("admin.exports.cv") }}</span>
        <button class="btn" :disabled="busy" @click="exportCv('en')">
          📄 {{ $t("admin.exports.en") }}
        </button>
        <button class="btn" :disabled="busy" @click="exportCv('de')">
          📄 {{ $t("admin.exports.de") }}
        </button>
      </div>
      <div class="dashboard-exports__row">
        <span class="dashboard-exports__label">{{ $t("admin.exports.certificates") }}</span>
        <button class="btn" :disabled="busy" @click="exportCerts('en')">
          🎓 {{ $t("admin.exports.en") }}
        </button>
        <button class="btn" :disabled="busy" @click="exportCerts('de')">
          🎓 {{ $t("admin.exports.de") }}
        </button>
      </div>
      <p v-if="error" class="admin-page__error">{{ error }}</p>
    </section>

    <div class="dashboard-grid">
      <RouterLink
        v-for="card in cards"
        :key="card.name"
        :to="{ name: card.route }"
        class="dashboard-card"
      >
        <span class="dashboard-card__title">{{ card.label }}</span>
        <span class="dashboard-card__arrow">→</span>
      </RouterLink>
    </div>

    <div class="dashboard-link">
      <RouterLink to="/">← {{ $t("admin.viewPublicCv") }}</RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { cvApi, type PdfChoice, type PdfOptions } from "@/api/admin";
import { downloadBlob } from "@/utils/downloadBlob";

const { t } = useI18n();

const STORAGE_KEY = "cv-export-choice";

/** Last choice of this browser; a convenience only, so every storage failure is ignored. */
function loadChoice(): PdfChoice {
  const fallback: PdfChoice = { design: "a", variant: "onepager", palette: "" };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<PdfChoice>;
    const variant = saved?.variant === "full" ? "full" : "onepager";
    const design = variant === "onepager" && saved?.design === "b" ? "b" : "a";
    const palette = typeof saved?.palette === "string" ? saved.palette : "";
    return { design, variant, palette };
  } catch {
    return fallback;
  }
}

const choice = reactive<PdfChoice>(loadChoice());

// The full version only exists as design A.
watch(
  () => choice.variant,
  (variant) => {
    if (variant === "full") choice.design = "a";
  },
);
watch(choice, (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // storage blocked: the choice just is not remembered
  }
});

const options = reactive<PdfOptions>({ palettes: [], default_palette: "", projects: [] });
const selectedProjects = ref<string[]>([]);

// Palettes and projects come from the server; a saved palette that no longer exists falls back.
onMounted(async () => {
  try {
    Object.assign(options, await cvApi.pdfOptions());
  } catch {
    return; // the form still works with the server defaults
  }
  if (!options.palettes.includes(choice.palette)) choice.palette = options.default_palette;
  selectedProjects.value = options.projects.filter((p) => p.show_in_pdf).map((p) => p.slug);
});

const busy = ref(false);
const error = ref<string | null>(null);

async function runExport(
  fn: () => Promise<Blob>,
  filename: string,
  emptyMsg: string,
): Promise<void> {
  busy.value = true;
  error.value = null;
  try {
    downloadBlob(await fn(), filename);
  } catch (e) {
    // A 404 means there's nothing to export yet (no published CV / no attachments).
    const status = (e as { response?: { status?: number } }).response?.status;
    error.value = status === 404 ? emptyMsg : t("admin.exports.failed");
  } finally {
    busy.value = false;
  }
}

/** Selected slugs in the admin order of the project list. */
function orderedProjects(): string[] {
  return options.projects
    .map((p) => p.slug)
    .filter((slug) => selectedProjects.value.includes(slug));
}

function exportCv(lang: "en" | "de"): Promise<void> {
  return runExport(
    () =>
      cvApi.pdf(
        lang,
        `${window.location.origin}/`,
        { ...choice },
        choice.variant === "full" && options.projects.length ? orderedProjects() : undefined,
      ),
    `Nicolas_Mischler_CV_${lang.toUpperCase()}${choice.variant === "full" ? "_full" : ""}${choice.design === "b" ? "_B" : ""}.pdf`,
    t("admin.exports.emptyCv"),
  );
}

function exportCerts(lang: "en" | "de"): Promise<void> {
  return runExport(
    () => cvApi.certificatesPdf(lang, `${window.location.origin}/`),
    `Nicolas_Mischler_Certificates_${lang.toUpperCase()}.pdf`,
    t("admin.exports.emptyCerts"),
  );
}

const cards = [
  { name: "person", route: "admin-person", label: t("admin.nav.person") },
  { name: "experience", route: "admin-experiences", label: t("nav.experience") },
  { name: "education", route: "admin-education", label: t("nav.education") },
  { name: "skills", route: "admin-skills", label: t("nav.skills") },
  { name: "certificates", route: "admin-certificates", label: t("nav.certificates") },
  { name: "projects", route: "admin-projects", label: t("nav.projects") },
  { name: "timeline", route: "admin-timeline", label: t("admin.nav.timeline") },
  { name: "technologies", route: "admin-technologies", label: t("admin.nav.technologies") },
  { name: "socialLinks", route: "admin-social-links", label: t("admin.nav.socialLinks") },
];
</script>

<style scoped>
.admin-page__title {
  font-size: 1.5rem;
  font-weight: 700;
  margin-bottom: var(--space-6);
}

.dashboard-exports {
  margin-bottom: var(--space-6);
  padding: var(--space-5);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.dashboard-exports__title {
  font-size: 1rem;
  font-weight: 700;
  margin-bottom: var(--space-4);
}

.dashboard-exports__row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.dashboard-exports__select {
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-fg);
}

.dashboard-exports__projects {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0 0 var(--space-2);
  padding: 0;
  border: 0;
}

.dashboard-exports__project {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.dashboard-exports__label {
  min-width: 7rem;
  font-weight: 600;
  color: var(--color-fg-muted);
}

.dashboard-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: var(--space-4);
}

.dashboard-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: var(--space-5);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  text-decoration: none;
  color: var(--color-fg);
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.dashboard-card:hover {
  border-color: var(--color-accent);
  box-shadow: var(--shadow-sm);
}

.dashboard-card__title {
  font-weight: 600;
}

.dashboard-link {
  margin-top: var(--space-8);
  font-size: 0.875rem;
}

.dashboard-link a {
  color: var(--color-accent);
  text-decoration: none;
}
</style>
