import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { loadRadioData } from "../api";
import { activeLanes, filterVisible, groupByLane, sortChapters } from "../chapters";
import { buildRadioModel } from "../core/mapping";
import { profileFromApi, type ApiLanguage, type ApiStackEntry } from "../core/profile";
import type { RadioPalette } from "../core/palette";
import type { Chapter, RadioAudio, RadioPerson } from "../types";
import { useLocaleStore } from "@/stores/locale";

const EMPTY_PERSON: RadioPerson = {
  full_name: "",
  title: "",
  title_de: "",
  tagline: "",
  tagline_de: "",
};

export const useRadioChaptersStore = defineStore("radioChapters", () => {
  const raw = ref<Chapter[]>([]);
  const person = ref<RadioPerson>(EMPTY_PERSON);
  const accessGranted = ref(false);
  const stack = ref<ApiStackEntry[]>([]);
  const languages = ref<ApiLanguage[]>([]);
  /** Palette of the CV payload; null keeps the static tokens. */
  const palette = ref<RadioPalette | null>(null);
  /** Spoken track of the CV payload; null while it is off. */
  const audio = ref<RadioAudio | null>(null);
  const locale = useLocaleStore();
  /** Reference date of the axis and durations; set at every load. */
  const now = ref(new Date());
  const source = ref<"api" | "fixture" | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  /** Visible (access-filtered) chapters, sorted per API contract. */
  const chapters = computed(() => sortChapters(filterVisible(raw.value, accessGranted.value)));
  const byLane = computed(() => groupByLane(chapters.value));
  const lanes = computed(() => activeLanes(chapters.value));
  /** True when key-only chapters may exist that the visitor cannot see. */
  const locked = computed(() => !accessGranted.value);

  /** Stack and languages from the CV payload; no fallback to the static profile. */
  const profile = computed(() => profileFromApi(stack.value, languages.value));

  /**
   * Display model (stations, episodes, axis) in the current language. Key
   * chapters are missing everywhere without access key; unlocking only changes
   * this value, so a view that follows the current chapter keeps it.
   */
  const model = computed(() =>
    buildRadioModel(
      { person: person.value, chapters: raw.value, accessGranted: accessGranted.value },
      locale.locale,
      now.value,
      profile.value,
    ),
  );

  async function load(): Promise<void> {
    mediaReloaded = false;
    now.value = new Date();
    loading.value = true;
    error.value = null;
    try {
      const data = await loadRadioData();
      raw.value = data.chapters;
      person.value = data.person;
      accessGranted.value = data.accessGranted;
      stack.value = data.stack;
      languages.value = data.languages;
      palette.value = data.palette;
      audio.value = data.audio;
      source.value = data.source;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Failed to load";
    } finally {
      loading.value = false;
    }
  }

  // Signed media URLs expire. They live in memory only (never in localStorage).
  let mediaReloaded = false;
  let mediaReload: Promise<void> | null = null;

  /**
   * Reload the chapters once to get fresh signed media URLs after an image
   * failed to load. Runs silently (no loading state, errors keep the old data).
   * Concurrent calls share one request; after one reload this is a no-op until
   * `load()` is called again.
   */
  function reloadForMedia(): Promise<void> {
    if (mediaReload !== null) return mediaReload;
    if (mediaReloaded) return Promise.resolve();
    mediaReloaded = true;
    mediaReload = loadRadioData()
      .then((data) => {
        raw.value = data.chapters;
        accessGranted.value = data.accessGranted;
        // Signed chapter clip URLs expire like the media URLs.
        audio.value = data.audio;
      })
      .catch(() => undefined)
      .finally(() => {
        mediaReload = null;
      });
    return mediaReload;
  }

  return {
    person,
    accessGranted,
    source,
    loading,
    error,
    chapters,
    byLane,
    lanes,
    locked,
    profile,
    palette,
    audio,
    model,
    load,
    reloadForMedia,
  };
});
