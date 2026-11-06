import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// web imports core through an alias to its source rather than a pnpm workspace
// link: Docker creates the link as a Linux symlink that Windows cannot delete,
// which breaks Sandcastle's worktree cleanup. See docs/adr/0004.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@turbo/core": fileURLToPath(new URL("../core/src/index.ts", import.meta.url)),
    },
  },
});
