import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    // dist/.vite/manifest.json lets scripts/check-bundle.mjs resolve the initial chunks of a route.
    manifest: true,
    // The only chunks above 500 kB are mermaid.core and its lazy diagram chunks (cynefin, ...).
    // Mermaid is imported dynamically in utils/readme.ts and loads on the admin README preview
    // only, never on the public site, so splitting further would not help. 750 kB keeps the
    // warning for any other chunk that grows.
    chunkSizeWarningLimit: 750,
  },
  server: {
    port: 3000,
    host: "0.0.0.0",
    proxy: {
      "/api": {
        target: process.env.VITE_DEV_PROXY_TARGET ?? "http://localhost:8000",
        changeOrigin: true,
      },
      "/media": {
        target: process.env.VITE_DEV_PROXY_TARGET ?? "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
});
