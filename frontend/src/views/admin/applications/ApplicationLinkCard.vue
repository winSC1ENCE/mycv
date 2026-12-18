<template>
  <AdminCard :title="t('adminApplicationDetail.link')">
    <template v-if="accessKey">
      <div class="row link-row" :class="{ off: !usable }" data-testid="app-key">
        <div class="main">
          <b>{{ accessKey.label || accessKey.token.slice(0, 8) }}</b>
          <span class="meta">
            {{ t("adminApplicationDetail.linkUntil", { date: until }) }}
            <span class="badge" :class="{ muted: !usable }">{{ stateLabel }}</span>
          </span>
          <code class="url">{{ url }}</code>
        </div>
        <div class="acts">
          <button
            class="btn ghost"
            type="button"
            :aria-label="t('adminApplicationDetail.linkCopy')"
            data-testid="app-key-copy"
            @click="emit('copy')"
          >
            <span aria-hidden="true">&#10064;</span>
          </button>
          <SwitchToggle
            :model-value="!!accessKey.is_active"
            :label="t('adminApplicationDetail.linkToggle')"
            @update:model-value="emit('toggle', $event)"
          />
        </div>
      </div>
    </template>
    <template v-else>
      <p class="muted-text">{{ t("adminApplicationDetail.linkNone") }}</p>
      <div class="field">
        <span class="lbl">{{ t("adminApplicationDetail.validity") }}</span>
        <SegControl
          v-model="days"
          :options="dayOptions"
          :aria-label="t('adminApplicationDetail.validity')"
        />
      </div>
      <p v-if="!canCreate" class="hint">{{ t("adminApplicationDetail.linkNeedCompany") }}</p>
      <button
        class="btn pri"
        type="button"
        :disabled="!canCreate || busy"
        data-testid="app-key-new"
        @click="emit('create', days)"
      >
        {{ t("adminApplicationDetail.linkCreate") }}
      </button>
    </template>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import SegControl from "@/components/admin/ui/SegControl.vue";
import SwitchToggle from "@/components/admin/ui/SwitchToggle.vue";
import type { ApplicationKey } from "@/api/admin/applications";

const props = defineProps<{
  accessKey: ApplicationKey | null;
  canCreate: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ create: [days: number]; copy: []; toggle: [active: boolean] }>();

const { t, locale } = useI18n();
const days = ref(30);
const dayOptions = computed(() =>
  [7, 30, 90].map((n) => ({ value: n, label: t("adminApplicationDetail.days", { n }) })),
);

const usable = computed(
  () => !!props.accessKey && props.accessKey.is_active && props.accessKey.is_valid,
);
const until = computed(() =>
  props.accessKey
    ? new Date(props.accessKey.expires_at).toLocaleDateString(
        locale.value === "de" ? "de-CH" : "en-GB",
      )
    : "",
);
const url = computed(() =>
  props.accessKey ? `${window.location.origin}/?key=${props.accessKey.token}` : "",
);
const stateLabel = computed(() => {
  if (!props.accessKey) return "";
  if (!props.accessKey.is_active) return t("adminApplicationDetail.linkBlocked");
  if (!props.accessKey.is_valid) return t("adminApplicationDetail.linkExpired");
  return t("adminApplicationDetail.linkActive");
});
</script>

<style scoped>
.link-row {
  grid-template-columns: minmax(0, 1fr) auto;
  padding-left: 18px;
}
.link-row.off {
  opacity: 0.8;
}
.url {
  display: block;
  font-size: 0.78rem;
  word-break: break-all;
  color: var(--muted);
}
.muted-text {
  margin: 0 0 12px;
  color: var(--muted);
}
.field {
  margin-bottom: 12px;
}
</style>
