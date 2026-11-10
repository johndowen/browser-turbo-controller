import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { serviceWorkerPlugin } from "./pwa.js";

export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorkerPlugin()],
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        // Test-only fake of the browser's Web Bluetooth.
        "src/testing/**",
      ],
      reporter: ["text-summary", "json-summary"],
      // Floor values are percentages, set just under the measured level.
      // See "Coverage floor" in the README for how and when to raise them.
      thresholds: { lines: 23, statements: 22, functions: 13, branches: 17 },
    },
  },
});
