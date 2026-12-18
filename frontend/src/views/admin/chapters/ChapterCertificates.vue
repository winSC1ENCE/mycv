<template>
  <AdminCard :title="t('adminChapters.cert.title')">
    <p v-if="loading" class="muted-line">{{ t("adminChapters.loading") }}</p>
    <p v-else-if="loadError" class="error" role="alert">{{ loadError }}</p>
    <template v-else>
      <SortableList
        v-if="items.length"
        :items="items"
        class="list"
        data-testid="cert-list"
        @reorder="onReorder"
      >
        <template #item="{ item, onHandleKeydown }">
          <ChapterCertificateRow
            :cert="item"
            :chapter-id="chapterId"
            :kind="kind"
            :open="openId === item.id"
            :is-radio="radio?.id === item.id"
            :radio-name="radioName"
            :technologies="technologies"
            :handle-keydown="onHandleKeydown"
            @toggle="openId = openId === item.id ? null : item.id"
            @remove="remove(item)"
          />
        </template>
      </SortableList>
      <div v-else class="empty">{{ t("adminChapters.cert.empty") }}</div>
      <p class="add-line">
        <button type="button" class="btn" data-testid="cert-add" @click="add">
          {{ t("adminChapters.cert.add") }}
        </button>
      </p>
    </template>
  </AdminCard>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminCard from "@/components/admin/ui/AdminCard.vue";
import SortableList from "@/components/admin/SortableList.vue";
import { adminCertificateApi, type ChapterKind } from "@/api/admin/chapters";
import { useUndoToast } from "@/composables/useUndoToast";
import {
  certFromApi,
  certPayload,
  emptyCert,
  radioCertificate,
  sortCertificates,
  type CertDraft,
} from "./chapterCertificates";
import ChapterCertificateRow from "./ChapterCertificateRow.vue";

const props = defineProps<{
  chapterId: number;
  kind: ChapterKind;
  technologies: Array<{ id: number; name: string }>;
}>();
const emit = defineEmits<{ change: [count: number] }>();

const { t } = useI18n();
const undoToast = useUndoToast();
const items = ref<CertDraft[]>([]);
const openId = ref<number | null>(null);
const loading = ref(true);
const loadError = ref("");

const radio = computed(() => radioCertificate(items.value));
const radioName = computed(() => {
  const c = radio.value;
  return c ? c.name_de.trim() || c.name.trim() : "";
});

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  try {
    items.value = sortCertificates(await adminCertificateApi.listForChapter(props.chapterId)).map(
      certFromApi,
    );
  } catch {
    loadError.value = t("adminChapters.cert.loadError");
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(() => props.chapterId, load);
watch(
  () => items.value.length,
  (n) => emit("change", n),
);

function add(): void {
  const cert = emptyCert(items.value.length);
  items.value = [...items.value, cert];
  openId.value = cert.id;
}

function onReorder(ids: number[]): void {
  const byId = new Map(items.value.map((c) => [c.id, c]));
  items.value = ids.map((id) => byId.get(id)).filter((c): c is CertDraft => c !== undefined);
  // Every row saves its own new `order` (autosave); the first one with a file is the radio's.
  items.value.forEach((c, i) => {
    c.order = i;
  });
}

async function remove(cert: CertDraft): Promise<void> {
  const index = items.value.findIndex((c) => c.id === cert.id);
  if (index < 0) return;
  const sid = cert.sid;
  const snapshot = JSON.parse(JSON.stringify(cert)) as CertDraft;
  const name = cert.name_de.trim() || cert.name.trim() || t("adminChapters.cert.noName");
  if (sid !== null) {
    try {
      await adminCertificateApi.destroy(sid);
    } catch {
      loadError.value = t("adminChapters.cert.deleteError");
      return;
    }
  }
  items.value = items.value.filter((c) => c.id !== cert.id);
  if (openId.value === cert.id) openId.value = null;
  undoToast.show(t("adminChapters.cert.deleted", { name }), async () => {
    const restored = { ...snapshot, id: emptyCert(0).id, sid: null as number | null };
    if (sid !== null) {
      const created = await adminCertificateApi.create(certPayload(snapshot, props.chapterId));
      restored.sid = created.id;
    }
    const next = [...items.value];
    next.splice(Math.min(index, next.length), 0, restored);
    items.value = next;
  });
}
</script>

<style scoped>
.add-line {
  margin: 14px 0 0;
}
.muted-line {
  color: var(--muted);
  margin: 0;
}
</style>
