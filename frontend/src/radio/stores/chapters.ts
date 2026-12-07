import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { loadRadioData } from "../api";
import { activeLanes, filterVisible, groupByLane, sortChapters } from "../chapters";
import type { Chapter, RadioPerson } from "../types";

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
  const source = ref<"api" | "fixture" | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  /** Visible (access-filtered) chapters, sorted per API contract. */
  const chapters = computed(() => sortChapters(filterVisible(raw.value, accessGranted.value)));
  const byLane = computed(() => groupByLane(chapters.value));
  const lanes = computed(() => activeLanes(chapters.value));
  /** True when key-only chapters may exist that the visitor cannot see. */
  const locked = computed(() => !accessGranted.value);

  async function load(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      const data = await loadRadioData();
      raw.value = data.chapters;
      person.value = data.person;
      accessGranted.value = data.accessGranted;
      source.value = data.source;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Failed to load";
    } finally {
      loading.value = false;
    }
  }

  return { person, accessGranted, source, loading, error, chapters, byLane, lanes, locked, load };
});
