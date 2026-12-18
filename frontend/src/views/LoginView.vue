<template>
  <div class="admin-root login-page" :data-admin-theme="theme">
    <button
      type="button"
      class="btn ghost theme-toggle"
      :aria-label="isDark ? 'Light mode' : 'Dark mode'"
      :aria-pressed="isDark"
      @click="toggleTheme"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"
        />
      </svg>
    </button>
    <main class="login-card">
      <div class="brand">
        <span class="led" aria-hidden="true"></span>
        <span>CV Radio<small>Admin</small></span>
      </div>
      <h1 class="login-title">{{ $t("admin.login") }}</h1>

      <form class="login-form" novalidate @submit.prevent="submit">
        <div class="field" :class="{ invalid: errors.username }">
          <label for="username">{{ $t("admin.username") }}</label>
          <input id="username" v-model="username" type="text" autocomplete="username" />
          <span v-if="errors.username" class="error">{{ errors.username }}</span>
        </div>

        <div class="field" :class="{ invalid: errors.password }">
          <label for="password">{{ $t("admin.password") }}</label>
          <input id="password" v-model="password" type="password" autocomplete="current-password" />
          <span v-if="errors.password" class="error">{{ errors.password }}</span>
        </div>

        <p v-if="apiError" class="api-error" role="alert">{{ apiError }}</p>

        <button class="btn pri submit" type="submit" :disabled="auth.isLoading">
          {{ auth.isLoading ? $t("common.loading") : $t("admin.login") }}
        </button>
      </form>
      <RouterLink class="back" to="/">CV Radio</RouterLink>
    </main>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { z } from "zod";
import { useAuthStore } from "@/stores/auth";
import { useAdminTheme } from "@/composables/useAdminTheme";
import "@/views/admin/admin-tokens.css";
import "@/views/admin/admin-base.css";

const schema = z.object({
  username: z.string().min(1, { error: "Username is required" }),
  password: z.string().min(1, { error: "Password is required" }),
});
type LoginValues = z.infer<typeof schema>;

const username = ref("");
const password = ref("");
const errors = reactive<Partial<Record<keyof LoginValues, string>>>({});
// A field error disappears as soon as the field is edited again.
watch(username, () => delete errors.username);
watch(password, () => delete errors.password);

/** Validate with zod; on success call `onValid`, else fill `errors` (first message per field). */
function handleSubmit(onValid: (values: LoginValues) => Promise<void>) {
  return async () => {
    const result = schema.safeParse({ username: username.value, password: password.value });
    delete errors.username;
    delete errors.password;
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof LoginValues;
        errors[field] ??= issue.message;
      }
      return;
    }
    await onValid(result.data);
  };
}

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const apiError = ref<string | null>(null);
// Same look and light/dark choice as the admin (U3); the theme is shared via localStorage.
const { theme, isDark, toggle: toggleTheme } = useAdminTheme();

const submit = handleSubmit(async (values) => {
  apiError.value = null;
  try {
    await auth.login(values.username, values.password);
    const next = typeof route.query.next === "string" ? route.query.next : "/admin";
    router.push(next);
  } catch (err: unknown) {
    if (err && typeof err === "object" && "response" in err) {
      const resp = (
        err as { response?: { status?: number; data?: { non_field_errors?: string[] } } }
      ).response;
      if (resp?.status === 429) {
        apiError.value = "Too many attempts. Please wait a minute.";
      } else {
        const msgs = resp?.data?.non_field_errors;
        apiError.value = msgs?.[0] ?? "Invalid username or password.";
      }
    } else {
      apiError.value = "Login failed. Please try again.";
    }
  }
});
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 24px 16px;
  background: var(--bg);
  color: var(--ink);
  position: relative;
}
.theme-toggle {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 44px;
  padding: 0;
}
.login-card {
  width: 100%;
  max-width: 400px;
  padding: 28px 24px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 22px;
  box-shadow: 0 10px 30px color-mix(in srgb, var(--ink) 8%, transparent);
  display: grid;
  gap: 18px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 800;
}
.brand small {
  display: block;
  font: 700 0.68rem/1 system-ui;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted);
}
.led {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}
.login-title {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 800;
}
.login-form {
  display: grid;
  gap: 16px;
}
.login-form .field {
  margin-bottom: 0;
}
.api-error {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--err);
}
.submit {
  width: 100%;
  min-height: 48px;
}
.back {
  justify-self: center;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--accent-text);
}
</style>
