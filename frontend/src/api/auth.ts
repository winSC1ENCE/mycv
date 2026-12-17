import { request } from "./request";
import type { User } from "./types";

export async function login(username: string, password: string): Promise<User> {
  return request<User>("POST", "/auth/login/", { username, password });
}

export async function logout(): Promise<void> {
  await request<void>("POST", "/auth/logout/");
}

/** The session user, or null for anonymous visitors (the API answers 204, not an error). */
export async function fetchMe(): Promise<User | null> {
  return (await request<User | undefined>("GET", "/auth/me/")) ?? null;
}
