import { request } from "./request";
import type { User } from "./types";

export async function login(username: string, password: string): Promise<User> {
  return request<User>("POST", "/auth/login/", { username, password });
}

export async function logout(): Promise<void> {
  await request<void>("POST", "/auth/logout/");
}

export async function fetchMe(): Promise<User> {
  return request<User>("GET", "/auth/me/");
}
