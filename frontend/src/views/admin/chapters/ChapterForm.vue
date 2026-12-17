<template>
  <form class="entity-form chapter-form" novalidate @submit.prevent="submit">
    <div class="chapter-form__row">
      <label>
        {{ $t("adminChapters.fields.kind") }}
        <select v-model="draft.kind" @change="onKindChange">
          <option v-for="k in KINDS" :key="k" :value="k">
            {{ $t("adminChapters.kind." + k) }}
          </option>
        </select>
      </label>
      <label v-if="SUBTYPES[draft.kind].length">
        {{ $t("adminChapters.subtype") }}
        <select v-model="draft.subtype">
          <option value="">{{ $t("adminChapters.subtypes.none") }}</option>
          <option v-for="s in SUBTYPES[draft.kind]" :key="s" :value="s">
            {{ $t("adminChapters.subtypes." + s) }}
          </option>
        </select>
      </label>
      <label>
        {{ $t("adminChapters.fields.visibility") }}
        <select v-model="draft.visibility">
          <option v-for="v in VISIBILITIES" :key="v" :value="v">
            {{ $t("adminChapters.visibility." + v) }}
          </option>
        </select>
      </label>
    </div>

    <div class="chapter-form__row">
      <label>
        {{ $t("adminChapters.fields.title") }}
        <input ref="titleInput" v-model="draft.title" required />
        <small v-if="msg('title')" class="form-error">{{ msg("title") }}</small>
      </label>
      <label>
        {{ $t("adminChapters.fields.title_de") }}
        <input v-model="draft.title_de" />
        <small v-if="serverMsg('title_de')" class="form-error">{{ serverMsg("title_de") }}</small>
      </label>
    </div>

    <div v-if="draft.kind !== 'hobby'" class="chapter-form__row">
      <label>
        {{ $t("adminChapters.fields.organisation") }}
        <input v-model="draft.organisation" />
      </label>
      <label>
        {{ $t("adminChapters.fields.location") }}
        <input v-model="draft.location" />
      </label>
    </div>

    <div class="chapter-form__row">
      <ChapterDateField
        v-model="draft.start"
        v-model:precision="draft.start_precision"
        :label="
          $t(draft.kind === 'milestone' ? 'adminChapters.date' : 'adminChapters.start') +
          (draft.kind === 'hobby' ? ' (' + $t('adminChapters.optionalHobby') + ')' : '')
        "
        :error="msg('start')"
      />
      <ChapterDateField
        v-if="hasEnd(draft.kind)"
        v-model="draft.end"
        v-model:precision="draft.end_precision"
        :label="$t('adminChapters.end')"
        :disabled="draft.ongoing"
        :error="msg('end')"
      >
        <label class="label--checkbox">
          <input v-model="draft.ongoing" type="checkbox" />
          {{ $t("adminChapters.ongoing") }}
        </label>
      </ChapterDateField>
    </div>

    <div class="chapter-form__row">
      <label>
        {{ $t("adminChapters.fields.summary") }}
        <textarea v-model="draft.summary" rows="3" />
      </label>
      <label>
        {{ $t("adminChapters.fields.summary_de") }}
        <textarea v-model="draft.summary_de" rows="3" />
      </label>
    </div>

    <div v-if="technologies.length" class="chapter-form__techs">
      <span>{{ $t("adminChapters.fields.technologies") }}</span>
      <label v-for="tech in technologies" :key="tech.id" class="label--checkbox">
        <input v-model="draft.technology_ids" type="checkbox" :value="tech.id" />
        {{ tech.name }}
      </label>
    </div>

    <details class="chapter-form__more">
      <summary>{{ $t("adminChapters.more") }}</summary>
      <div class="chapter-form__row">
        <label>
          {{ $t("adminChapters.fields.short_title") }}
          <input v-model="draft.short_title" />
        </label>
        <label>
          {{ $t("adminChapters.fields.short_title_de") }}
          <input v-model="draft.short_title_de" />
        </label>
      </div>
      <div class="chapter-form__row">
        <label>
          {{ $t("adminChapters.fields.details") }}
          <textarea v-model="draft.details" rows="5" />
        </label>
        <label>
          {{ $t("adminChapters.fields.details_de") }}
          <textarea v-model="draft.details_de" rows="5" />
        </label>
      </div>
      <div v-if="draft.kind === 'project'" class="chapter-form__row">
        <label>
          {{ $t("adminChapters.fields.url") }}
          <input v-model="draft.url" type="url" />
          <small v-if="msg('url')" class="form-error">{{ msg("url") }}</small>
        </label>
        <label>
          {{ $t("adminChapters.fields.repo_url") }}
          <input v-model="draft.repo_url" type="url" />
          <small v-if="msg('repo_url')" class="form-error">{{ msg("repo_url") }}</small>
        </label>
      </div>
      <div class="chapter-form__row">
        <label>
          {{ $t("adminChapters.fields.order") }}
          <input v-model.number="draft.order" type="number" />
        </label>
        <label class="label--checkbox">
          <input v-model="draft.show_in_pdf" type="checkbox" />
          {{ $t("adminChapters.fields.show_in_pdf") }}
        </label>
        <label class="label--checkbox">
          <input v-model="draft.is_published" type="checkbox" />
          {{ $t("adminChapters.fields.is_published") }}
        </label>
      </div>
    </details>

    <ChapterMediaSection :chapter-id="draft.id" />

    <p v-if="stale" class="form-error" role="alert" data-test="stale">
      {{ $t("adminChapters.stale") }}
      <button class="btn" type="button" data-test="reload" @click="$emit('reload')">
        {{ $t("adminChapters.reload") }}
      </button>
    </p>
    <p
      v-else-if="serverMsg('_') || serverMsg('non_field_errors') || serverMsg('detail')"
      class="form-error"
      role="alert"
    >
      {{ serverMsg("_") || serverMsg("non_field_errors") || serverMsg("detail") }}
    </p>
    <div class="form-panel__footer">
      <button class="btn btn--primary" type="submit">{{ $t("adminChapters.save") }}</button>
      <button class="btn" type="button" @click="$emit('cancel')">
        {{ $t("adminChapters.cancel") }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { FieldErrors } from "@/api/adminChapters";
import ChapterDateField from "./ChapterDateField.vue";
import ChapterMediaSection from "./ChapterMediaSection.vue";
import { KINDS, SUBTYPES, hasEnd, validateDraft, type ChapterDraft } from "./chapterForm";
import { STALE } from "./store";

const VISIBILITIES = ["public", "key", "private"];
const draft = defineModel<ChapterDraft>("draft", { required: true });
const props = defineProps<{
  technologies: Array<{ id: number; name: string }>;
  serverErrors: FieldErrors | null;
}>();
const emit = defineEmits<{ submit: []; cancel: []; reload: [] }>();

const { t } = useI18n();
const clientErrors = ref<Record<string, string>>({});
const titleInput = ref<HTMLInputElement | null>(null);

onMounted(() => titleInput.value?.focus());

/** The record was changed after this form loaded it (409); nothing was saved. */
const stale = computed(() => props.serverErrors?.[STALE] !== undefined);

function msg(field: string): string {
  const key = clientErrors.value[field];
  return key ? t("adminChapters.errors." + key) : serverMsg(field);
}

function serverMsg(field: string): string {
  return props.serverErrors?.[field]?.join(" ") ?? "";
}

function onKindChange(): void {
  if (!SUBTYPES[draft.value.kind].includes(draft.value.subtype)) draft.value.subtype = "";
}

function submit(): void {
  clientErrors.value = validateDraft(draft.value);
  if (Object.keys(clientErrors.value).length === 0) emit("submit");
}
</script>

<style scoped>
.chapter-form__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: flex-start;
}
.chapter-form__row > * {
  flex: 1 1 14rem;
}
.chapter-form__techs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.chapter-form textarea {
  width: 100%;
}
</style>
