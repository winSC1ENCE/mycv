<template>
  <article class="legal-sec" :class="{ off: !form.is_visible }" data-testid="legal-section">
    <header class="legal-sec__head">
      <button
        class="handle drag-handle"
        type="button"
        :aria-label="t('adminUi.dragHandle')"
        @keydown="onHandleKeydown"
      >
        <svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="9" cy="6" r="1.6" />
          <circle cx="15" cy="6" r="1.6" />
          <circle cx="9" cy="12" r="1.6" />
          <circle cx="15" cy="12" r="1.6" />
          <circle cx="9" cy="18" r="1.6" />
          <circle cx="15" cy="18" r="1.6" />
        </svg>
      </button>
      <div class="legal-sec__name">
        <b>{{ shownTitle }}</b>
        <span class="meta">
          <span class="badge muted">{{ section.key }}</span>
          <span v-if="!form.is_visible" class="badge muted">{{
            t("adminLegal.privacy.hidden")
          }}</span>
          <span v-if="section.key === 'credits'" class="badge">{{
            t("adminLegal.privacy.credits")
          }}</span>
        </span>
      </div>
      <div class="acts">
        <SwitchToggle v-model="form.is_visible" data-testid="legal-visible">
          <span aria-hidden="true">{{ t("adminLegal.privacy.visible") }}</span>
          <span class="sr-only">{{ t("adminLegal.privacy.visibleOf", { name: shownTitle }) }}</span>
        </SwitchToggle>
        <button
          class="btn ghost del"
          type="button"
          data-testid="legal-delete"
          :aria-label="t('adminLegal.privacy.remove', { name: shownTitle })"
          @click="remove"
        >
          &times;
        </button>
      </div>
    </header>
    <div class="legal-sec__body">
      <BiTextField
        v-model:de="form.title_de"
        v-model:en="form.title"
        :label="t('adminLegal.privacy.sectionTitle')"
        :limit="TITLE_LIMIT"
        required
      />
      <p v-if="titleMissing" class="legal-sec__error" role="alert">
        {{ t("adminLegal.privacy.titleRequired") }}
      </p>
      <BiTextField
        v-model:de="form.body_de"
        v-model:en="form.body"
        :label="t('adminLegal.privacy.sectionBody')"
        multiline
        :rows="6"
        :limit="PRIVACY_BODY_LIMIT"
        :hint="t('adminLegal.privacy.markdownHint')"
      />
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useAutosave } from "@/composables/useAutosave";
import { legalApi, PRIVACY_BODY_LIMIT, type PrivacySection } from "@/api/admin/legal";

const TITLE_LIMIT = 120;

const props = defineProps<{
  section: PrivacySection;
  onHandleKeydown: (e: KeyboardEvent) => void;
}>();
const emit = defineEmits<{ remove: [snapshot: PrivacySection]; reload: [] }>();
const { t, locale } = useI18n();

interface Form {
  title: string;
  title_de: string;
  body: string;
  body_de: string;
  is_visible: boolean;
}

function fromSection(s: PrivacySection): Form {
  return {
    title: s.title,
    title_de: s.title_de ?? "",
    body: s.body ?? "",
    body_de: s.body_de ?? "",
    is_visible: s.is_visible ?? true,
  };
}

const form = reactive<Form>(fromSection(props.section));
// Version token for the optimistic lock; the parent also moves it on reordering.
const version = ref(props.section.updated_at);
watch(
  () => props.section.updated_at,
  (next) => {
    version.value = next;
  },
);

const titleMissing = ref(false);

const autosave = useAutosave<Form>(
  async (value) => {
    const saved = await legalApi.updateSection(props.section.id, {
      ...value,
      expected_updated_at: version.value,
    });
    version.value = saved.updated_at;
  },
  { onReload: () => emit("reload") },
);

watch(
  form,
  (value) => {
    titleMissing.value = value.title.trim() === "";
    if (titleMissing.value) {
      autosave.cancel();
      return;
    }
    autosave.schedule({ ...value });
  },
  { deep: true },
);

const shownTitle = computed(() => {
  const primary = locale.value === "de" ? form.title_de : form.title;
  const other = locale.value === "de" ? form.title : form.title_de;
  return primary.trim() || other.trim() || t("adminLegal.privacy.untitled");
});

function remove(): void {
  autosave.cancel();
  emit("remove", { ...props.section, ...form, updated_at: version.value });
}
</script>

<style scoped>
.legal-sec {
  position: relative;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
  overflow: hidden;
  padding: 6px 12px 14px 6px;
}
.legal-sec::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 5px;
  background: var(--accent);
}
.legal-sec.off::before {
  background: var(--line);
}
.legal-sec__head {
  display: grid;
  grid-template-columns: 44px 1fr;
  align-items: center;
  gap: 4px 10px;
}
.legal-sec__name {
  min-width: 0;
}
.legal-sec__name b {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 0.82rem;
  color: var(--muted);
}
.acts {
  grid-column: 1 / -1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-left: 10px;
}
.legal-sec__body {
  display: grid;
  gap: 12px;
  padding: 6px 0 0 10px;
}
.legal-sec__error {
  margin: 0;
  color: var(--err);
  font-size: 0.85rem;
}
@media (min-width: 720px) {
  .legal-sec__head {
    grid-template-columns: 44px 1fr auto;
  }
  .acts {
    grid-column: auto;
    padding-left: 0;
  }
}
</style>
