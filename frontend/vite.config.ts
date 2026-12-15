import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const backend = "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    // In development Vite serves the page on :5173 and forwards API and socket
    // traffic to FastAPI on :8000, so the browser only ever talks to one origin.
    proxy: {
      "/rooms": backend,
      "/characters": backend,
      "/decks": backend,
      "/ws": { target: backend, ws: true },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["src/test-setup.ts"],
  },
});
