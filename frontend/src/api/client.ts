import type { MediaCredit } from "@/radio/types";
import type { Cv } from "./types";
import { request } from "./request";

const ACCESS_KEY_STORAGE = "mycv:access_key";

export function getStoredAccessKey(): string | null {
  return localStorage.getItem(ACCESS_KEY_STORAGE);
}

export function storeAccessKey(token: string): void {
  localStorage.setItem(ACCESS_KEY_STORAGE, token);
}

export function clearAccessKey(): void {
  localStorage.removeItem(ACCESS_KEY_STORAGE);
}

export async function fetchCv(): Promise<Cv> {
  const key = getStoredAccessKey();
  const url = key ? `/cv/?key=${encodeURIComponent(key)}` : "/cv/";
  return request<Cv>("GET", url);
}

/** One public credit group (#157): identical credit and the chapters it appears in. */
export interface MediaCreditEntry {
  credit: MediaCredit;
  chapters: { title: string; title_de: string }[];
}

/** Credits of all publicly visible third-party images (anonymous, no key). */
export async function fetchMediaCredits(): Promise<MediaCreditEntry[]> {
  return request<MediaCreditEntry[]>("GET", "/media-credits/");
}
