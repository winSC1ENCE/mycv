<template>
  <AdminPage :title="pageTitle" :kicker="t('adminChapters.title')">
    <template #actions>
      <RouterLink class="btn ghost" :to="{ name: 'admin-chapters' }" data-testid="chapter-back">
        {{ t("adminChapters.back") }}
      </RouterLink>
    </template>

    <p v-if="loading" class="muted-line">{{ t("adminChapters.loading") }}</p>
    <div v-else-if="notFound" class="empty" data-testid="chapter-notfound">
      {{ t("adminChapters.notFound") }}
      <RouterLink :to="{ name: 'admin-chapters' }">{{ t("adminChapters.toList") }}</RouterLink>
    </div>
    <div v-else-if="draft" class="detail">
      <AdminCard :title="t('adminChapters.sections.basics')">
        <div class="field">
          <span id="lbl-kind" class="lbl">{{ t("adminChapters.fields.kind") }}</span>
          <div class="chips" role="group" aria-labelledby="lbl-kind">
            <ChipToggle
              v-for="k in KINDS"
              :key="k"
              :model-value="draft.kind === k"
              :label="t('adminChapters.kind.' + k)"
              :color="`var(--c-${kindToLane(k)})`"
              :data-testid="`kind-${k}`"
              @update:model-value="setKind(k)"
            />
          </div>
        </div>
        <div v-if="SUBTYPES[draft.kind].length" class="field">
          <label for="f-subtype">{{ t("adminChapters.subtype") }}</label>
          <select id="f-subtype" v-model="draft.subtype" data-testid="subtype">
            <option value="">{{ t("adminChapters.subtypes.none") }}</option>
            <option v-for="s in SUBTYPES[draft.kind]" :key="s" :value="s">
              {{ t("adminChapters.subtypes." + s) }}
            </option>
          </select>
        </div>
        <div class="row3">
          <div v-if="draft.kind !== 'hobby'" class="field">
            <label for="f-org">{{ t("adminChapters.fields.organisation") }}</label>
            <input id="f-org" v-model="draft.organisation" maxlength="160" />
          </div>
          <ChapterDateField
            v-model="draft.start"
            v-model:precision="draft.start_precision"
            :label="startLabel"
            :error="msg('start')"
          />
          <ChapterDateField
            v-if="hasEnd(draft.kind)"
            v-model="draft.end"
            v-model:precision="draft.end_precision"
            :label="t('adminChapters.endLabel')"
            :disabled="draft.ongoing"
            :error="msg('end')"
          >
            <SwitchToggle v-model="draft.ongoing" :label="t('adminChapters.ongoing')" />
          </ChapterDateField>
        </div>
      </AdminCard>

      <AdminCard :title="t('adminChapters.sections.texts')">
        <BiTextField
          v-model:de="draft.title_de"
          v-model:en="draft.title"
          :label="t('adminChapters.fields.title')"
          :limit="160"
          required
        />
        <p v-if="msg('title')" class="error" role="alert">{{ msg("title") }}</p>
        <BiTextField
          v-model:de="draft.short_title_de"
          v-model:en="draft.short_title"
          :label="t('adminChapters.fields.short_title')"
          :limit="80"
        />
        <BiTextField
          v-model:de="draft.summary_de"
          v-model:en="draft.summary"
          :label="t('adminChapters.fields.summary')"
          multiline
          :rows="3"
        />
        <BiTextField
          v-model:de="draft.details_de"
          v-model:en="draft.details"
          :label="t('adminChapters.fields.details')"
          multiline
          :rows="6"
        />
      </AdminCard>

      <AdminCard :title="t('adminChapters.sections.more')">
        <div class="row3">
          <div class="field">
            <label for="f-location">{{ t("adminChapters.fields.location") }}</label>
            <input id="f-location" v-model="draft.location" maxlength="160" />
          </div>
          <div class="field" :class="{ invalid: !!msg('url') }">
            <label for="f-url">{{ t("adminChapters.fields.url") }}</label>
            <input id="f-url" v-model="draft.url" type="url" placeholder="https://" />
            <span v-if="msg('url')" class="error" role="alert">{{ msg("url") }}</span>
          </div>
          <div class="field" :class="{ invalid: !!msg('repo_url') }">
            <label for="f-repo">{{ t("adminChapters.fields.repo_url") }}</label>
            <input id="f-repo" v-model="draft.repo_url" type="url" placeholder="https://" />
            <span v-if="msg('repo_url')" class="error" role="alert">{{ msg("repo_url") }}</span>
          </div>
        </div>
        <div v-if="technologies.length" class="field">
          <span id="lbl-tech" class="lbl">{{ t("adminChapters.fields.technologies") }}</span>
          <div class="chips" role="group" aria-labelledby="lbl-tech">
            <ChipToggle
              v-for="tech in technologies"
              :key="tech.id"
              :model-value="draft.technology_ids.includes(tech.id)"
              :label="tech.name"
              @update:model-value="toggleTech(tech.id)"
            />
          </div>
        </div>
      </AdminCard>

      <ChapterCertificates
        v-if="draft.id"
        :chapter-id="draft.id"
        :kind="draft.kind"
        :technologies="technologies"
        @change="certCount = $event"
      />
      <AdminCard v-else :title="t('adminChapters.cert.title')">
        <p class="muted-line" data-testid="cert-save-first">
          {{ t("adminChapters.cert.saveFirst") }}
        </p>
      </AdminCard>

      <AdminCard :title="t('adminChapters.sections.visibility')">
        <SegControl
          v-model="draft.visibility"
          :options="visibilityOptions"
          :aria-label="t('adminChapters.fields.visibility')"
        />
        <p class="vis-hint">{{ t("adminChapters.visibilityHint." + draft.visibility) }}</p>
        <SwitchToggle v-model="draft.show_in_pdf" :label="t('adminChapters.fields.show_in_pdf')" />
      </AdminCard>

      <ChapterSpeechCard v-if="draft.id" :chapter-id="draft.id" :revision="draft.updated_at" />

      <ChapterMediaSection :chapter-id="draft.id" />

      <p v-if="serverMsg('_')" class="error" role="alert">{{ serverMsg("_") }}</p>
      <div class="foot">
        <RouterLink class="btn" :to="{ name: 'admin-chapters' }" data-testid="chapter-done">
          {{ t("adminChapters.done") }}
        </RouterLink>
        <button
          v-if="draft.id"
          type="button"
          class="btn danger"
          data-testid="chapter-delete"
          @click="removeChapter"
        >
          {{ t("adminChapters.delete") }}
        </button>
        <span v-if="draft.id && certCount" class="muted-line">{{
          t("adminChapters.deleteHint", { n: certCount }, certCount)
        }}</span>
      </div>
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import ChipToggle from "@/components/admin/ui/ChipToggle.vue";
import { kindToLane } from "@/components/admin/ui/LaneDot.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import {
  adminCertificateApi,
  adminChapterApi,
  chapterMediaApi,
  fieldErrorsOf,
  linkMedia,
  listTechnologies,
  type ChapterKind,
  type ChapterVisibility,
  type FieldErrors,
} from "@/api/admin/chapters";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import { notifyChaptersChanged } from "./chapterEvents";
import {
  KINDS,
  SUBTYPES,
  chapterTitle,
  draftFromChapter,
  draftToPatch,
  draftToPayload,
  hasEnd,
  newDraft,
  validateDraft,
  type ChapterDraft,
} from "./chapterForm";
import ChapterCertificates from "./ChapterCertificates.vue";
import ChapterDateField from "./ChapterDateField.vue";
import ChapterMediaSection from "./ChapterMediaSection.vue";
import ChapterSpeechCard from "./ChapterSpeechCard.vue";
import { registerChapterLocales } from "./registerLocales";

registerChapterLocales();
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const undoToast = useUndoToast();

const VISIBILITIES: ChapterVisibility[] = ["public", "key", "private"];

const draft = ref<ChapterDraft | null>(null);
const loading = ref(true);
const notFound = ref(false);
const touched = ref(false);
const serverErrors = ref<FieldErrors | null>(null);
const technologies = ref<Array<{ id: number; name: string }>>([]);
const certCount = ref(0);
// Skip the autosave for changes that come from loading/saving, not from the user.
let applying = false;

const routeId = computed(() => String(route.params.id ?? ""));
const isNew = computed(() => routeId.value === "neu");

const pageTitle = computed(() =>
  draft.value
    ? chapterTitle(draft.value) || t("adminChapters.newChapter")
    : t("adminChapters.title"),
);
const startLabel = computed(
  () =>
    t(draft.value?.kind === "milestone" ? "adminChapters.date" : "adminChapters.startLabel") +
    (draft.value?.kind === "hobby" ? ` (${t("adminChapters.optionalHobby")})` : ""),
);
const visibilityOptions = computed(() =>
  VISIBILITIES.map((v) => ({ value: v, label: t("adminChapters.visibility." + v) })),
);

const clientErrors = computed(() => (draft.value ? validateDraft(draft.value) : {}));

function serverMsg(field: string): string {
  return serverErrors.value?.[field]?.join(" ") ?? "";
}

function msg(field: string): string {
  const key = clientErrors.value[field];
  // "required" only after the first edit, so a fresh form does not start red.
  if (key && (key !== "required" || touched.value)) return t("adminChapters.errors." + key);
  return serverMsg(field);
}

function setKind(kind: ChapterKind): void {
  const d = draft.value;
  if (!d || d.kind === kind) return;
  d.kind = kind;
  if (!SUBTYPES[kind].includes(d.subtype)) d.subtype = "";
  if (kind === "milestone") d.ongoing = true;
}

function toggleTech(id: number): void {
  const d = draft.value;
  if (!d) return;
  d.technology_ids = d.technology_ids.includes(id)
    ? d.technology_ids.filter((x) => x !== id)
    : [...d.technology_ids, id];
}

/** Change the draft without triggering an autosave (the watcher runs in a later microtask). */
function quiet(change: () => void): void {
  applying = true;
  change();
  void Promise.resolve().then(() => {
    applying = false;
  });
}

function adopt(next: ChapterDraft): void {
  quiet(() => {
    draft.value = next;
  });
}

async function load(): Promise<void> {
  loading.value = true;
  notFound.value = false;
  serverErrors.value = null;
  touched.value = false;
  autosave.cancel();
  try {
    if (isNew.value) {
      adopt(newDraft("work"));
    } else {
      const id = Number(routeId.value);
      if (!Number.isInteger(id)) {
        notFound.value = true;
        return;
      }
      adopt(draftFromChapter(await adminChapterApi.retrieve(id)));
    }
  } catch {
    notFound.value = true;
  } finally {
    loading.value = false;
  }
}

const autosave = useAutosave<ChapterDraft>(
  async (snapshot) => {
    serverErrors.value = null;
    try {
      if (!snapshot.id) {
        const created = await adminChapterApi.create(draftToPayload(snapshot));
        const live = draft.value;
        if (live) {
          quiet(() => {
            live.id = created.id;
            live.updated_at = created.updated_at;
            live.baseline = draftToPayload(live);
          });
        }
        notifyChaptersChanged();
        // The new chapter now has an id: certificates and media become available.
        await router.replace({ name: "admin-chapter", params: { id: created.id } });
        return;
      }
      // An earlier save may have moved the version token and the baseline on: use the live ones.
      const live0 = draft.value;
      if (live0 && live0.id === snapshot.id) {
        snapshot.updated_at = live0.updated_at;
        snapshot.baseline = live0.baseline;
      }
      const saved = await adminChapterApi.update(snapshot.id, draftToPatch(snapshot));
      const live = draft.value;
      if (live && live.id === snapshot.id) {
        quiet(() => {
          live.updated_at = saved.updated_at;
          live.baseline = draftToPayload({ ...snapshot, updated_at: saved.updated_at });
        });
      }
    } catch (err) {
      const fields = fieldErrorsOf(err);
      if (fields) serverErrors.value = fields;
      throw err;
    }
  },
  { onReload: load },
);

watch(
  draft,
  (value) => {
    if (!value || applying) return;
    touched.value = true;
    if (Object.keys(validateDraft(value)).length > 0) return;
    autosave.schedule(JSON.parse(JSON.stringify(value)) as ChapterDraft);
  },
  { deep: true },
);

// A new chapter replaces its route with the id: keep the open draft, only reload for other ids.
watch(routeId, (id, old) => {
  if (draft.value?.id && String(draft.value.id) === id) return;
  if (id !== old) void load();
});

onMounted(async () => {
  await load();
  try {
    technologies.value = await listTechnologies();
  } catch {
    // Technologies are optional: the chapter can be edited without the chips.
  }
});

async function removeChapter(): Promise<void> {
  const d = draft.value;
  if (!d?.id) return;
  const id = d.id;
  await autosave.flush();
  const snapshot = draftToPayload(d);
  const title = chapterTitle(d) || t("adminChapters.untitled");
  let media: Awaited<ReturnType<typeof chapterMediaApi.list>>;
  let certs: Awaited<ReturnType<typeof adminCertificateApi.listForChapter>>;
  try {
    // Abort when the lists fail: without them the delete could not be undone.
    media = await chapterMediaApi.list(id);
    certs = await adminCertificateApi.listForChapter(id);
  } catch {
    serverErrors.value = { _: [t("adminChapters.deleteError")] };
    return;
  }
  try {
    // The server refuses to delete a chapter that still has media: unlink it first.
    for (const m of media) await chapterMediaApi.remove(id, m.id);
    await adminChapterApi.destroy(id);
  } catch {
    // Put back what was unlinked before the failure.
    let rollbackFailed = false;
    for (const m of media) {
      await linkMedia(id, {
        media_id: m.media.id,
        role: m.role,
        requires_key: m.requires_key,
        order: m.order,
      }).catch(() => {
        rollbackFailed = true;
      });
    }
    serverErrors.value = {
      _: [
        t("adminChapters.deleteError") +
          (rollbackFailed ? ` ${t("adminChapters.rollbackError")}` : ""),
      ],
    };
    return;
  }
  autosave.cancel();
  notifyChaptersChanged();
  undoToast.show(
    t("adminChapters.deleted", { title }) +
      (certs.length
        ? `, ${t("adminChapters.deletedCerts", { n: certs.length }, certs.length)}`
        : ""),
    async () => {
      const created = await adminChapterApi.create(snapshot);
      for (const m of media) {
        await linkMedia(created.id, {
          media_id: m.media.id,
          role: m.role,
          requires_key: m.requires_key,
          order: m.order,
        });
      }
      for (const c of certs) await adminCertificateApi.update(c.id, { chapter: created.id });
      media = [];
      notifyChaptersChanged();
    },
  );
  await router.push({ name: "admin-chapters" });
}
</script>

<style scoped>
.detail {
  display: grid;
  gap: 16px;
}
.muted-line {
  color: var(--muted);
  margin: 0;
}
.vis-hint {
  color: var(--muted);
  font-size: 0.85rem;
  margin: 10px 0;
}
.foot {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
}
</style>
