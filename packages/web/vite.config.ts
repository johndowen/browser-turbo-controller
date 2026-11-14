import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { serviceWorkerPlugin } from "./pwa.js";

export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  plugins: [react(), serviceWorkerPlugin()],
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/testing/**"],
      reporter: ["text-summary", "json-summary"],
      thresholds: { lines: 23, statements: 22, functions: 13, branches: 17 },
    },
  },
});
