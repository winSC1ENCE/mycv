import { defineStore } from "pinia";
import { ref } from "vue";
import {
  adminChapterApi,
  fieldErrorsOf,
  type AdminChapter,
  type ChapterFilter,
  type FieldErrors,
} from "@/api/adminChapters";
import { extractApiError } from "@/api/errors";
import { draftToPayload, type ChapterDraft } from "./chapterForm";

export const useAdminChaptersStore = defineStore("adminChapters", () => {
  const items = ref<AdminChapter[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const filter = ref<ChapterFilter>({ kind: "", visibility: "" });
  // Only the newest load may write: a quick filter change must not be overwritten by an older reply.
  let latest = 0;

  async function load(): Promise<void> {
    const token = ++latest;
    loading.value = true;
    error.value = null;
    try {
      const result = await adminChapterApi.list({ ...filter.value });
      if (token === latest) items.value = result;
    } catch (err) {
      if (token === latest) error.value = extractApiError(err, "Failed to load.");
    } finally {
      if (token === latest) loading.value = false;
    }
  }

  /** Save a draft. Returns null on success, else field errors ("_" = general). */
  async function save(draft: ChapterDraft): Promise<FieldErrors | null> {
    try {
      const payload = draftToPayload(draft);
      if (draft.id) await adminChapterApi.update(draft.id, payload);
      else await adminChapterApi.create(payload);
      await load();
      return null;
    } catch (err) {
      return fieldErrorsOf(err) ?? { _: [extractApiError(err)] };
    }
  }

  async function remove(id: number): Promise<boolean> {
    try {
      await adminChapterApi.destroy(id);
      await load();
      return true;
    } catch (err) {
      error.value = extractApiError(err, "Delete failed.");
      return false;
    }
  }

  return { items, loading, error, filter, load, save, remove };
});
