import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { serviceWorkerPlugin } from "./pwa.js";

export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorkerPlugin()],
});
