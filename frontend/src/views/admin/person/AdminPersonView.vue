<template>
  <AdminPage :title="t('adminPerson.title')" :kicker="t('adminPerson.kicker')">
    <p v-if="loading" role="status">{{ t("adminPerson.loading") }}</p>
    <div v-else-if="loadError" class="load-error" role="alert">
      <p>{{ t("adminPerson.loadFailed") }}</p>
      <button type="button" class="btn" @click="load">{{ t("adminPerson.retry") }}</button>
    </div>

    <div v-else-if="form" class="detail">
      <AdminCard :title="t('adminPerson.contact.title')">
        <div class="row3">
          <div class="field" :class="{ invalid: missing('first_name') }">
            <label for="p-first_name">
              {{ t("adminPerson.contact.firstName") }} <span class="req" aria-hidden="true">*</span>
            </label>
            <input
              id="p-first_name"
              v-model="form.first_name"
              type="text"
              maxlength="80"
              autocomplete="off"
              required
              :aria-invalid="missing('first_name')"
            />
            <span class="hint">{{
              missing("first_name") ? t("adminPerson.contact.required") : ""
            }}</span>
          </div>
          <div class="field" :class="{ invalid: missing('last_name') }">
            <label for="p-last_name">
              {{ t("adminPerson.contact.lastName") }} <span class="req" aria-hidden="true">*</span>
            </label>
            <input
              id="p-last_name"
              v-model="form.last_name"
              type="text"
              maxlength="80"
              autocomplete="off"
              required
              :aria-invalid="missing('last_name')"
            />
            <span class="hint">{{
              missing("last_name") ? t("adminPerson.contact.required") : ""
            }}</span>
          </div>
          <div class="field">
            <label for="p-location">{{ t("adminPerson.contact.location") }}</label>
            <input id="p-location" v-model="form.location" type="text" maxlength="160" />
          </div>
        </div>
        <div class="row3">
          <div class="field" :class="{ invalid: emailBad('email') }">
            <label for="p-email">
              {{ t("adminPerson.contact.email") }} <span class="req" aria-hidden="true">*</span>
            </label>
            <input
              id="p-email"
              v-model="form.email"
              type="email"
              inputmode="email"
              required
              :aria-invalid="emailBad('email')"
            />
            <span class="hint">{{
              emailBad("email") ? t("adminPerson.contact.invalidEmail") : ""
            }}</span>
          </div>
          <div class="field" :class="{ invalid: emailBad('public_email') }">
            <label for="p-public_email">{{ t("adminPerson.contact.publicEmail") }}</label>
            <input
              id="p-public_email"
              v-model="form.public_email"
              type="email"
              inputmode="email"
              :aria-invalid="emailBad('public_email')"
            />
            <span class="hint">{{
              emailBad("public_email")
                ? t("adminPerson.contact.invalidEmail")
                : t("adminPerson.contact.publicEmailHint")
            }}</span>
          </div>
          <div class="field">
            <label for="p-phone">{{ t("adminPerson.contact.phone") }}</label>
            <input id="p-phone" v-model="form.phone" type="tel" maxlength="40" />
          </div>
        </div>
        <div class="field">
          <label for="p-address">{{ t("adminPerson.contact.address") }}</label>
          <input id="p-address" v-model="form.address" type="text" maxlength="200" />
        </div>
      </AdminCard>

      <AdminCard :title="t('adminPerson.texts.title')">
        <BiTextField
          v-model:de="form.title_de"
          v-model:en="form.title"
          :label="t('adminPerson.texts.jobTitle')"
          :hint="missing('title') ? t('adminPerson.contact.required') : undefined"
        />
        <BiTextField
          v-model:de="form.tagline_de"
          v-model:en="form.tagline"
          :label="t('adminPerson.texts.tagline')"
          :limit="TAGLINE_MAX"
        />
        <p class="note">{{ t("adminPerson.texts.taglineHint") }}</p>
        <BiTextField
          v-model:de="form.summary_de"
          v-model:en="form.summary"
          :label="t('adminPerson.texts.summary')"
          :hint="t('adminPerson.texts.summaryHint')"
          multiline
          :rows="6"
        />
        <BiTextField
          v-model:de="form.radio_summary_de"
          v-model:en="form.radio_summary"
          :label="t('adminPerson.texts.radio')"
          :limit="RADIO_SUMMARY_MAX"
          multiline
          :rows="4"
        />
        <p class="note">{{ t("adminPerson.texts.radioHint") }}</p>
      </AdminCard>

      <AdminCard :title="t('adminPerson.photos.title')">
        <div class="photos">
          <PersonPhotoSlot
            testid="photo-portrait"
            :label="t('adminPerson.photos.portrait')"
            :url="photoUrls.photo"
            @uploaded="setPhoto('photo', $event)"
            @remove="removePhoto('photo', t('adminPerson.photos.portrait'))"
          />
          <PersonPhotoSlot
            testid="photo-avatar"
            :label="t('adminPerson.photos.avatar')"
            :url="photoUrls.photo_funny"
            @uploaded="setPhoto('photo_funny', $event)"
            @remove="removePhoto('photo_funny', t('adminPerson.photos.avatar'))"
          />
        </div>
        <p class="note">{{ t("adminPerson.photos.note") }}</p>
      </AdminCard>

      <AdminCard :title="t('adminPerson.links.title')">
        <p v-if="linkError" class="load-error" role="alert">{{ t("adminPerson.loadFailed") }}</p>
        <p v-else-if="links.length === 0" class="empty">{{ t("adminPerson.links.empty") }}</p>
        <SortableList
          v-else
          :items="links"
          class="list"
          data-testid="link-list"
          @reorder="onReorder"
        >
          <template #item="{ item, index, onHandleKeydown }">
            <PersonLinkRow
              :link="item"
              :order="index"
              :on-handle-keydown="onHandleKeydown"
              @change="Object.assign(item, $event)"
              @created="onCreated(item, $event)"
              @remove="removeLink(item)"
            />
          </template>
        </SortableList>
        <p class="add">
          <button type="button" class="btn" data-testid="link-add" @click="addLink">
            + {{ t("adminPerson.links.add") }}
          </button>
        </p>
      </AdminCard>

      <AdminCard :title="t('adminPerson.personal.title')">
        <div class="row3">
          <div class="field">
            <label for="p-birth">{{ t("adminPerson.personal.birth") }}</label>
            <input id="p-birth" v-model="form.date_of_birth" type="date" />
          </div>
          <div class="field">
            <label for="p-civil-de">{{ t("adminPerson.personal.civilDe") }}</label>
            <input
              id="p-civil-de"
              v-model="form.zivilstand_de"
              type="text"
              maxlength="40"
              lang="de"
            />
          </div>
          <div class="field">
            <label for="p-civil-en">{{ t("adminPerson.personal.civilEn") }}</label>
            <input id="p-civil-en" v-model="form.zivilstand" type="text" maxlength="40" lang="en" />
          </div>
        </div>
      </AdminCard>
    </div>
  </AdminPage>
</template>

<script setup lang="ts">
import { inject, onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { matchedRouteKey, onBeforeRouteLeave } from "vue-router";
import AdminPage from "@/components/admin/ui/AdminPage.vue";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import BiTextField from "@/components/admin/ui/BiTextField.vue";
import SortableList from "@/components/admin/SortableList.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  linkAdminApi,
  personAdminApi,
  RADIO_SUMMARY_MAX,
  TAGLINE_MAX,
  type PersonDetail,
  type PersonLink,
  type PersonPatch,
} from "@/api/admin/person";
import type { MediaAsset } from "@/api/types";
import PersonLinkRow, { type LinkItem } from "./PersonLinkRow.vue";
import PersonPhotoSlot from "./PersonPhotoSlot.vue";
import { registerLocales } from "./registerLocales";

interface PersonForm {
  first_name: string;
  last_name: string;
  location: string;
  email: string;
  public_email: string;
  phone: string;
  address: string;
  title: string;
  title_de: string;
  tagline: string;
  tagline_de: string;
  summary: string;
  summary_de: string;
  radio_summary: string;
  radio_summary_de: string;
  date_of_birth: string;
  zivilstand: string;
  zivilstand_de: string;
  photo: number | null;
  photo_funny: number | null;
}
type PhotoField = "photo" | "photo_funny";

const { t } = useI18n();
registerLocales();
const undoToast = useUndoToast();

const form = ref<PersonForm | null>(null);
const photoUrls = reactive<Record<PhotoField, string | null>>({ photo: null, photo_funny: null });
const loading = ref(true);
const loadError = ref(false);
const links = ref<LinkItem[]>([]);
const linkError = ref(false);

let slug = "";
let updatedAt = "";
let lastSaved = "";
let draftSeq = 0;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function missing(key: "first_name" | "last_name" | "title"): boolean {
  return form.value !== null && form.value[key].trim() === "";
}
function emailBad(key: "email" | "public_email"): boolean {
  if (!form.value) return false;
  const v = form.value[key].trim();
  if (key === "email") return v === "" || !EMAIL_RE.test(v);
  return v !== "" && !EMAIL_RE.test(v);
}
function valid(): boolean {
  return (
    !missing("first_name") &&
    !missing("last_name") &&
    !missing("title") &&
    !emailBad("email") &&
    !emailBad("public_email")
  );
}

function payload(f: PersonForm): PersonPatch {
  return { ...f, date_of_birth: f.date_of_birth === "" ? null : f.date_of_birth };
}

const autosave = useAutosave<PersonPatch>(
  async (value) => {
    const stored = await personAdminApi.patch(slug, { ...value, expected_updated_at: updatedAt });
    updatedAt = stored.updated_at;
    lastSaved = JSON.stringify(value);
  },
  { onReload: () => void load() },
);

function leaveGuard(): boolean {
  // An invalid edit is never saved: do not drop it silently.
  const f = form.value;
  if (f && !valid() && JSON.stringify(payload(f)) !== lastSaved) {
    return window.confirm(t("adminPerson.leaveInvalid"));
  }
  return true;
}
if (inject(matchedRouteKey, null)) onBeforeRouteLeave(leaveGuard);

watch(
  form,
  (f) => {
    if (!f || !valid()) return;
    const body = payload(f);
    if (JSON.stringify(body) !== lastSaved) autosave.schedule(body);
  },
  { deep: true },
);

function fromDetail(p: PersonDetail): PersonForm {
  return {
    first_name: p.first_name,
    last_name: p.last_name,
    location: p.location ?? "",
    email: p.email,
    public_email: p.public_email ?? "",
    phone: p.phone ?? "",
    address: p.address ?? "",
    title: p.title,
    title_de: p.title_de ?? "",
    tagline: p.tagline ?? "",
    tagline_de: p.tagline_de ?? "",
    summary: p.summary ?? "",
    summary_de: p.summary_de ?? "",
    radio_summary: p.radio_summary ?? "",
    radio_summary_de: p.radio_summary_de ?? "",
    date_of_birth: p.date_of_birth ?? "",
    zivilstand: p.zivilstand ?? "",
    zivilstand_de: p.zivilstand_de ?? "",
    photo: p.photo?.id ?? null,
    photo_funny: p.photo_funny?.id ?? null,
  };
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = false;
  try {
    const p = await personAdminApi.load();
    slug = p.slug;
    updatedAt = p.updated_at;
    const next = fromDetail(p);
    lastSaved = JSON.stringify(payload(next));
    photoUrls.photo = p.photo?.url ?? null;
    photoUrls.photo_funny = p.photo_funny?.url ?? null;
    form.value = next;
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
  await loadLinks();
}

function toItem(l: PersonLink): LinkItem {
  return {
    id: l.id,
    serverId: l.id,
    platform: l.platform,
    label: l.label ?? "",
    url: l.url,
    is_published: l.is_published ?? true,
  };
}

async function loadLinks(): Promise<void> {
  linkError.value = false;
  try {
    links.value = (await linkAdminApi.list()).map(toItem);
  } catch {
    linkError.value = true;
  }
}

onMounted(load);

// Photos: the link is saved at once through the normal autosave.
function setPhoto(field: PhotoField, asset: MediaAsset): void {
  if (!form.value) return;
  photoUrls[field] = asset.url;
  form.value[field] = asset.id;
}

function removePhoto(field: PhotoField, name: string): void {
  if (!form.value) return;
  const prevId = form.value[field];
  const prevUrl = photoUrls[field];
  photoUrls[field] = null;
  form.value[field] = null;
  undoToast.show(t("adminPerson.photos.removed", { name }), () => {
    if (!form.value) return;
    photoUrls[field] = prevUrl;
    form.value[field] = prevId;
  });
}

// Links
function addLink(): void {
  draftSeq -= 1;
  // New array: SortableList copies `items` on identity change only.
  links.value = [
    ...links.value,
    { id: draftSeq, serverId: null, platform: "github", label: "", url: "", is_published: true },
  ];
}

function onCreated(item: LinkItem, saved: PersonLink): void {
  item.serverId = saved.id;
}

async function onReorder(ids: number[]): Promise<void> {
  const byId = new Map(links.value.map((l) => [l.id, l]));
  const ordered = ids.map((id) => byId.get(id)).filter((l): l is LinkItem => l !== undefined);
  links.value = ordered;
  const server = ordered.flatMap((l) => (l.serverId === null ? [] : [l.serverId]));
  await linkAdminApi.reorder(server);
}

async function removeLink(item: LinkItem): Promise<void> {
  const index = links.value.findIndex((l) => l.id === item.id);
  if (index < 0) return;
  links.value = links.value.filter((l) => l.id !== item.id);
  if (item.serverId === null) return;
  const gone = { ...item };
  await linkAdminApi.remove(gone.serverId as number);
  undoToast.show(
    t("adminPerson.links.deleted", {
      name: gone.label || t(`adminPerson.links.platforms.${gone.platform}`),
    }),
    async () => {
      const saved = await linkAdminApi.create({
        platform: gone.platform,
        label: gone.label,
        url: gone.url,
        is_published: gone.is_published,
        order: index,
      });
      const restored = { ...toItem(saved), id: saved.id };
      const next = [...links.value];
      next.splice(Math.min(index, next.length), 0, restored);
      links.value = next;
      await linkAdminApi.reorder(
        links.value.flatMap((l) => (l.serverId === null ? [] : [l.serverId])),
      );
    },
  );
}
</script>

<style scoped>
.detail {
  display: grid;
  gap: 16px;
  max-width: 980px;
}
.photos {
  display: flex;
  gap: 32px;
  flex-wrap: wrap;
}
.note {
  margin: 0 0 14px;
  font-size: 0.82rem;
  color: var(--muted);
}
.add {
  margin: 14px 0 0;
}
.load-error {
  color: var(--err);
  font-weight: 700;
}
</style>
