<template>
  <AdminPage :title="t('adminDesign.title')" :kicker="t('adminDesign.kicker')">
    <p v-if="loading" class="design-state" role="status">{{ t("adminDesign.loading") }}</p>
    <div v-else-if="loadFailed" class="design-state" role="alert">
      <p>{{ t("adminDesign.loadError") }}</p>
      <button type="button" class="btn" data-test="design-retry" @click="load">
        {{ t("adminDesign.retry") }}
      </button>
    </div>
    <template v-else>
      <div class="grid two">
        <AdminCard :title="t('adminDesign.paletteTitle')">
          <div
            class="pal-grid"
            role="radiogroup"
            :aria-label="t('adminDesign.paletteLabel')"
            data-test="palette-grid"
          >
            <button
              v-for="name in paletteNames"
              :key="name"
              type="button"
              class="pal"
              role="radio"
              :aria-checked="name === radio"
              :data-palette="name"
              :style="{ '--pbg': tokens[name].bg, '--pink': tokens[name].ink }"
              @click="pickRadio(name)"
            >
              <span class="sw4" aria-hidden="true">
                <i
                  v-for="key in SWATCH_KEYS"
                  :key="key"
                  :style="{ background: tokens[name][key] }"
                />
              </span>
              <b>{{ name }}</b>
            </button>
          </div>
          <p class="radio-hint">{{ t("adminDesign.paletteHint") }}</p>
        </AdminCard>

        <AdminCard :title="t('adminDesign.previewTitle')">
          <div class="pal-prev" :style="previewStyle" data-test="palette-preview">
            <div class="pp-top">
              <span class="pp-dot" />
              <b>{{ t("adminDesign.previewBrand") }}</b>
              <span class="pp-live">{{ t("adminDesign.previewLive") }}</span>
            </div>
            <div class="pp-card">
              <b>{{ previewName }}</b>
              <span>{{ previewTitle }}</span>
              <div class="pp-lanes">
                <div v-for="lane in LANES" :key="lane.key">
                  <span>{{ t(`adminDesign.lanes.${lane.key}`) }}</span>
                  <i :style="{ background: `var(--pv-${lane.key})`, width: `${lane.width}%` }" />
                </div>
              </div>
              <span class="pp-btn">{{ t("adminDesign.previewPlay") }}</span>
            </div>
          </div>
        </AdminCard>
      </div>

      <AdminCard :title="t('adminDesign.pdfTitle')">
        <div class="row2">
          <div class="field">
            <span class="lbl">{{ t("adminDesign.format") }}</span>
            <SegControl
              :model-value="format"
              :options="formatOptions"
              :aria-label="t('adminDesign.format')"
              data-test="pdf-format"
              @update:model-value="pickFormat"
            />
          </div>
          <div class="field">
            <span class="lbl">{{ t("adminDesign.pdfPalette") }}</span>
            <SegControl
              :model-value="pdfSame ? 'same' : 'own'"
              :options="sameOptions"
              :aria-label="t('adminDesign.pdfPalette')"
              data-test="pdf-palette-mode"
              @update:model-value="pickSame"
            />
            <select
              v-if="!pdfSame"
              :value="pdfOwn"
              :aria-label="t('adminDesign.pdfPaletteSelect')"
              data-test="pdf-palette-select"
              @change="pickPdfPalette(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="name in paletteNames" :key="name" :value="name">{{ name }}</option>
            </select>
          </div>
        </div>
        <p class="radio-hint">{{ t("adminDesign.pdfHint") }}</p>
        <div class="pdf-preview">
          <button
            v-for="lang in LANGS"
            :key="lang"
            type="button"
            class="btn"
            :disabled="previewBusy"
            :data-test="`pdf-preview-${lang}`"
            @click="previewPdf(lang)"
          >
            {{ t("adminDesign.previewPdfLang", { lang: lang.toUpperCase() }) }}
          </button>
          <span class="hint" aria-live="polite">{{
            previewBusy ? t("adminDesign.previewBusy") : t("adminDesign.previewPdfHint")
          }}</span>
        </div>
        <p v-if="previewError" class="error" role="alert">{{ previewError }}</p>
      </AdminCard>
    </template>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import { designApi, type DesignWrite, type PdfDesign, type PdfVariant } from "@/api/admin/design";
import { useAdminPalette, type AdminPalette } from "@/composables/useAdminPalette";
import { useAdminTheme } from "@/composables/useAdminTheme";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import { DEFAULT_PALETTE, PALETTES, paletteTokens } from "./palettes";
import { registerLocales } from "./registerLocales";

/** Allowed PDF formats (backend: `full` only with design `a`). Key is `design-variant`. */
const FORMATS = ["a-full", "a-onepager", "b-onepager"] as const;
type Format = (typeof FORMATS)[number];

const SWATCH_KEYS = ["accent", "work", "school", "life"] as const;
const LANES = [
  { key: "work", width: 70 },
  { key: "school", width: 45 },
  { key: "life", width: 30 },
] as const;
const LANGS = ["de", "en"] as const;

const { t, locale } = useI18n();
registerLocales();

const { setPalette } = useAdminPalette();
const { isDark } = useAdminTheme();
const undoToast = useUndoToast();

const loading = ref(true);
const loadFailed = ref(false);
const slug = ref("");
const updatedAt = ref<string | undefined>(undefined);
const firstName = ref("");
const lastName = ref("");
const titles = ref({ en: "", de: "" });

const radio = ref(DEFAULT_PALETTE);
const format = ref<Format>("a-full");
const pdfSame = ref(true);
const pdfOwn = ref(DEFAULT_PALETTE);
const apiNames = ref<string[]>([]);
const extraTokens = ref<Record<string, AdminPalette>>({});

const previewBusy = ref(false);
const previewError = ref("");

const tokens = computed<Record<string, AdminPalette>>(() => ({
  ...PALETTES,
  ...extraTokens.value,
}));
/** All palettes with known tokens; the backend order wins, tokens of unknown names are missing. */
const paletteNames = computed<string[]>(() => {
  const known = apiNames.value.filter((name) => name in tokens.value);
  return known.length ? known : Object.keys(tokens.value);
});

const formatOptions = computed(() =>
  FORMATS.map((value) => ({ value, label: t(`adminDesign.formats.${value}`) })),
);
const sameOptions = computed(() => [
  { value: "same", label: t("adminDesign.sameAsRadio") },
  { value: "own", label: t("adminDesign.own") },
]);

const previewName = computed(() => {
  const name = `${firstName.value} ${lastName.value}`.trim();
  return name || t("adminDesign.previewName");
});
const previewTitle = computed(() => {
  const title = locale.value === "de" ? titles.value.de || titles.value.en : titles.value.en;
  return title || t("adminDesign.previewTitleFallback");
});
/**
 * Preview colours. Lanes and accent always follow the chosen palette; surfaces use the palette in
 * light mode and the admin's own derived dark tones in dark mode (as the shell does).
 */
const previewStyle = computed(() => {
  const p = paletteTokens(radio.value);
  const base: Record<string, string> = {
    "--pv-accent": p.accent,
    "--pv-work": p.work,
    "--pv-school": p.school,
    "--pv-life": p.life,
  };
  if (isDark.value) {
    return {
      ...base,
      "--pv-bg": "var(--bg)",
      "--pv-surface": "var(--surface)",
      "--pv-ink": "var(--ink)",
      "--pv-muted": "var(--muted)",
    };
  }
  return {
    ...base,
    "--pv-bg": p.bg,
    "--pv-surface": p.surface,
    "--pv-ink": p.ink,
    "--pv-muted": p.muted,
  };
});

function payload(): DesignWrite {
  const [design, variant] = format.value.split("-") as [PdfDesign, PdfVariant];
  return {
    radio_palette: radio.value,
    pdf_design: design,
    pdf_variant: variant,
    pdf_palette: pdfSame.value ? "" : pdfOwn.value,
  };
}

const autosave = useAutosave<DesignWrite>(
  async (value) => {
    const stored = await designApi.save(slug.value, {
      ...value,
      expected_updated_at: updatedAt.value,
    });
    updatedAt.value = stored.updated_at ?? updatedAt.value;
  },
  { onReload: () => void load() },
);

function applyRadio(): void {
  setPalette(paletteTokens(radio.value));
}

function changed(): void {
  autosave.schedule(payload());
}

function pickRadio(name: string): void {
  if (name === radio.value) return;
  const previous = radio.value;
  radio.value = name;
  applyRadio();
  changed();
  undoToast.show(t("adminDesign.paletteChanged", { name }), () => {
    radio.value = previous;
    applyRadio();
    changed();
  });
}

function pickFormat(next: Format): void {
  if (next === format.value) return;
  const previous = format.value;
  format.value = next;
  changed();
  undoToast.show(t("adminDesign.pdfChanged"), () => {
    format.value = previous;
    changed();
  });
}

function pickSame(mode: string): void {
  const same = mode === "same";
  if (same === pdfSame.value) return;
  pdfSame.value = same;
  if (!same && !(pdfOwn.value in tokens.value)) pdfOwn.value = radio.value;
  changed();
}

function pickPdfPalette(name: string): void {
  pdfOwn.value = name;
  changed();
}

async function load(): Promise<void> {
  loading.value = true;
  loadFailed.value = false;
  try {
    const [person, names] = await Promise.all([
      designApi.load(),
      designApi.paletteNames().catch(() => [] as string[]),
    ]);
    apiNames.value = names;
    slug.value = person.slug;
    updatedAt.value = person.updated_at;
    firstName.value = person.first_name ?? "";
    lastName.value = person.last_name ?? "";
    titles.value = { en: person.title ?? "", de: person.title_de ?? "" };
    if (person.palette?.name && !(person.palette.name in PALETTES)) {
      extraTokens.value = { [person.palette.name]: person.palette };
    }
    radio.value = person.radio_palette || DEFAULT_PALETTE;
    format.value =
      person.pdf_design === "b"
        ? "b-onepager"
        : person.pdf_variant === "full"
          ? "a-full"
          : "a-onepager";
    pdfSame.value = !person.pdf_palette;
    pdfOwn.value = person.pdf_palette || radio.value;
    applyRadio();
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

/** Open the PDF with the current defaults in a new tab (opened first so the click still counts). */
async function previewPdf(lang: "de" | "en"): Promise<void> {
  previewError.value = "";
  const tab = window.open("", "_blank");
  if (!tab) {
    previewError.value = t("adminDesign.popupBlocked");
    return;
  }
  previewBusy.value = true;
  try {
    const { pdf_design, pdf_variant, pdf_palette } = payload();
    const blob = await designApi.previewPdf(
      lang,
      pdf_design ?? "a",
      pdf_variant ?? "onepager",
      pdf_palette ?? "",
    );
    const url = URL.createObjectURL(blob);
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab.close();
    const status = (e as { response?: { status?: number } }).response?.status;
    previewError.value =
      status === 404 ? t("adminDesign.previewEmpty") : t("adminDesign.previewFailed");
  } finally {
    previewBusy.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.design-state {
  color: var(--muted);
}
.pal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 8px;
}
.pal {
  display: grid;
  gap: 8px;
  justify-items: start;
  padding: 10px 12px;
  min-height: 44px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--pbg);
  color: var(--pink);
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  cursor: pointer;
}
.pal[aria-checked="true"] {
  outline: 3px solid var(--accent);
  outline-offset: 1px;
}
.pal:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}
.sw4 {
  display: flex;
  gap: 4px;
}
.sw4 i {
  width: 18px;
  height: 18px;
  border-radius: 50%;
}
.pal-prev {
  background: var(--pv-bg);
  color: var(--pv-ink);
  border-radius: 18px;
  padding: 14px;
  display: grid;
  gap: 12px;
  border: 1px solid var(--line);
}
.pp-top {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
}
.pp-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--pv-accent);
}
.pp-live {
  margin-left: auto;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: var(--pv-accent);
}
.pp-card {
  background: var(--pv-surface);
  border-radius: 14px;
  padding: 14px;
  display: grid;
  gap: 6px;
}
.pp-card > span:not(.pp-btn) {
  color: var(--pv-muted);
  font-size: 0.9rem;
}
.pp-lanes {
  display: grid;
  gap: 6px;
  margin: 6px 0;
}
.pp-lanes div {
  display: grid;
  grid-template-columns: 6.5em 1fr;
  align-items: center;
  font-size: 0.8rem;
  color: var(--pv-muted);
}
.pp-lanes i {
  display: block;
  height: 8px;
  border-radius: 4px;
}
.pp-btn {
  justify-self: start;
  background: var(--pv-accent);
  color: #fff;
  border-radius: 999px;
  padding: 8px 16px;
  font-weight: 700;
  font-size: 0.85rem;
}
.field select {
  margin-top: 8px;
  min-height: 44px;
}
.pdf-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.pdf-preview .hint {
  color: var(--muted);
  font-size: 0.85rem;
}
</style>
