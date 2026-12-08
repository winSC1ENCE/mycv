import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE ?? "/api";

/**
 * axios instance for the admin area (uploads, blobs, CRUD). Only admin chunks import it, so
 * axios stays out of the initial bundle of the radio start page (see `request.ts`).
 */
export const http = axios.create({ baseURL, withCredentials: true, timeout: 10_000 });

// Attach CSRF token from cookie on all state-changing requests
http.interceptors.request.use((config) => {
  const method = config.method?.toUpperCase() ?? "";
  if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
    const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    if (match) config.headers["X-CSRFToken"] = match[1];
  }
  return config;
});
