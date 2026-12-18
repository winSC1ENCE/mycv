<template>
  <div class="row link-row" :data-testid="`link-row-${link.id}`">
    <button
      type="button"
      class="handle drag-handle"
      :aria-label="t('adminPerson.links.move', { name })"
      :title="t('adminUi.dragHandle')"
      @keydown="onHandleKeydown"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
        <circle cx="9" cy="6" r="1.6" />
        <circle cx="15" cy="6" r="1.6" />
        <circle cx="9" cy="12" r="1.6" />
        <circle cx="15" cy="12" r="1.6" />
        <circle cx="9" cy="18" r="1.6" />
        <circle cx="15" cy="18" r="1.6" />
      </svg>
    </button>
    <div class="link-fields">
      <div class="field">
        <label :for="`${uid}-platform`">{{ t("adminPerson.links.platform") }}</label>
        <select
          :id="`${uid}-platform`"
          :value="link.platform"
          @change="
            emit('change', { platform: ($event.target as HTMLSelectElement).value as LinkPlatform })
          "
        >
          <option v-for="p in PLATFORMS" :key="p" :value="p">
            {{ t(`adminPerson.links.platforms.${p}`) }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${uid}-label`">{{ t("adminPerson.links.label") }}</label>
        <input
          :id="`${uid}-label`"
          type="text"
          maxlength="80"
          :value="link.label"
          @input="emit('change', { label: ($event.target as HTMLInputElement).value })"
        />
      </div>
      <div class="field url" :class="{ invalid: urlInvalid }">
        <label :for="`${uid}-url`">{{ t("adminPerson.links.url") }}</label>
        <input
          :id="`${uid}-url`"
          type="url"
          inputmode="url"
          placeholder="https://"
          :value="link.url"
          :aria-invalid="urlInvalid"
          @input="emit('change', { url: ($event.target as HTMLInputElement).value })"
        />
        <span v-if="urlInvalid || draft" class="hint">{{ t("adminPerson.links.urlHint") }}</span>
      </div>
    </div>
    <SwitchToggle
      class="vis"
      :model-value="link.is_published"
      :label="t('adminPerson.links.visible')"
      @update:model-value="emit('change', { is_published: $event })"
    />
    <button
      type="button"
      class="btn ghost del"
      :aria-label="t('adminPerson.links.delete', { name })"
      @click="onRemove"
    >
      &times;
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import { useAutosave } from "@/composables/useAutosave";
import { linkAdminApi, PLATFORMS, type LinkPlatform, type PersonLink } from "@/api/admin/person";

/** Client side state of one link; `serverId` is null until the first successful save. */
export interface LinkItem {
  /** Stable client key (the server id for loaded links, a negative number for new ones). */
  id: number;
  serverId: number | null;
  platform: LinkPlatform;
  label: string;
  url: string;
  is_published: boolean;
}

const props = defineProps<{
  link: LinkItem;
  /** Position in the list, sent as `order` when the link is created. */
  order: number;
  onHandleKeydown: (e: KeyboardEvent) => void;
}>();
const emit = defineEmits<{
  change: [patch: Partial<LinkItem>];
  created: [saved: PersonLink];
  remove: [];
}>();
const { t } = useI18n();
const uid = `lnk-${Math.random().toString(36).slice(2, 7)}`;

const name = computed(
  () => props.link.label || t(`adminPerson.links.platforms.${props.link.platform}`),
);
const draft = computed(() => props.link.serverId === null);

/** True for a non-empty value that is not an absolute http(s) address. */
function badUrl(url: string): boolean {
  if (url.trim() === "") return false;
  try {
    const u = new URL(url.trim());
    return u.protocol !== "http:" && u.protocol !== "https:";
  } catch {
    return true;
  }
}
const urlInvalid = computed(() => badUrl(props.link.url));
const urlValid = computed(() => props.link.url.trim() !== "" && !badUrl(props.link.url));

interface Snapshot {
  serverId: number | null;
  platform: LinkPlatform;
  label: string;
  url: string;
  is_published: boolean;
  order: number;
}

const autosave = useAutosave<Snapshot>(async (v) => {
  const body = {
    platform: v.platform,
    label: v.label,
    url: v.url.trim(),
    is_published: v.is_published,
  };
  if (v.serverId === null) {
    // First save of a new link: the backend needs a valid address.
    emit("created", await linkAdminApi.create({ ...body, order: v.order }));
  } else {
    await linkAdminApi.patch(v.serverId, body);
  }
});

watch(
  () => [props.link.platform, props.link.label, props.link.url, props.link.is_published],
  () => {
    if (!urlValid.value) return;
    autosave.schedule({
      serverId: props.link.serverId,
      platform: props.link.platform,
      label: props.link.label,
      url: props.link.url,
      is_published: props.link.is_published,
      order: props.order,
    });
  },
);

function onRemove(): void {
  autosave.cancel();
  emit("remove");
}
</script>

<style scoped>
.link-row {
  grid-template-columns: 44px minmax(0, 1fr) auto 44px;
  align-items: start;
}
.link-row .handle,
.link-row .del {
  margin-top: 4px;
}
.link-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 4px 12px;
  padding: 6px 0;
  min-width: 0;
}
.link-fields .field {
  margin-bottom: 0;
}
.link-fields .url {
  grid-column: 1 / -1;
}
.vis {
  margin-top: 26px;
}
.del {
  min-width: 44px;
  min-height: 44px;
  font-size: 1.3rem;
}
@media (max-width: 720px) {
  .link-row {
    grid-template-columns: 44px minmax(0, 1fr) 44px;
  }
  .link-fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .vis {
    grid-column: 2;
    grid-row: 2;
    margin-top: 0;
  }
  .del {
    grid-column: 3;
    grid-row: 1;
  }
}
</style>
