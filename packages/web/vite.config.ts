import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { handshakePlugin } from "./handshakePlugin.js";
import { serviceWorkerPlugin } from "./pwa.js";

function commitSha(): string {
  const env = process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
  if (env) return env;
  try {
    return execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function versionPlugin() {
  let outDir = "";
  return {
    name: "version-json",
    apply: "build",
    configResolved(config: { root: string; build: { outDir: string } }) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      let commit: string;
      try {
        commit = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
      } catch {
        commit = commitSha();
      }
      writeFileSync(join(outDir, "version.json"), JSON.stringify({ commit }));
    },
  };
}

function devServer() {
  const cert = process.env.DEV_HTTPS_CERT;
  const key = process.env.DEV_HTTPS_KEY;
  if (!cert || !key) return { host: "127.0.0.1", port: 5173, strictPort: true };
  return {
    host: true,
    port: 5173,
    strictPort: true,
    https: { cert: readFileSync(cert), key: readFileSync(key) },
  };
}

export default defineConfig({
  define: {
    __COMMIT_SHA__: JSON.stringify(commitSha()),
    __CRASH_TEST__: JSON.stringify(!process.env.VERCEL),
  },
  base: "./",
  build: {
    sourcemap: "hidden",
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        remote: fileURLToPath(new URL("remote.html", import.meta.url)),
      },
    },
  },
  server: devServer(),
  plugins: [react(), serviceWorkerPlugin(), versionPlugin(), handshakePlugin()],
  test: {
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/testing/**"],
      reporter: ["text-summary", "json-summary"],
      thresholds: { lines: 23, statements: 22, functions: 13, branches: 17 },
    },
  },
});
