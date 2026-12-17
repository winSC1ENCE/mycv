import { defineStore } from "pinia";
import { ref } from "vue";
import {
  adminChapterApi,
  fieldErrorsOf,
  type AdminChapter,
  type ChapterFilter,
  type FieldErrors,
} from "@/api/adminChapters";
import { extractApiError, isStaleUpdate } from "@/api/errors";
import { draftToPatch, draftToPayload, type ChapterDraft } from "./chapterForm";

/** Key in the field errors of `save` that marks a 409 (stale form). */
export const STALE = "_stale";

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

  /**
   * Save a draft. Returns null on success, else field errors ("_" = general,
   * `STALE` = the record was changed meanwhile, 409, nothing was saved).
   */
  async function save(draft: ChapterDraft): Promise<FieldErrors | null> {
    try {
      if (draft.id) await adminChapterApi.update(draft.id, draftToPatch(draft));
      else await adminChapterApi.create(draftToPayload(draft));
      await load();
      return null;
    } catch (err) {
      if (isStaleUpdate(err)) return { [STALE]: [""] };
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
