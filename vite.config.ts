import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
  // Injected CSS saves a render-blocking request.
  plugins: [svelte({ compilerOptions: { css: "injected" } })],
  build: { modulePreload: { polyfill: false } },
});
