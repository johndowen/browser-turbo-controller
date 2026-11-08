import { defineConfig } from "vitest/config";

// Floor values are percentages, set just under the measured level.
// See "Coverage floor" in the README for how and when to raise them.
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}"],
      reporter: ["text-summary", "json-summary"],
      thresholds: { lines: 97, statements: 95, functions: 97, branches: 86 },
    },
  },
});
