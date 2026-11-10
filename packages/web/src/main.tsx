import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { Catalogue } from "./Catalogue.js";
import "./tokens.css";
import "./forms.css";
import "./focus.css";
import "./motion.css";
import "./components.css";
import { startKeyboard } from "./confirm.js";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

const showCatalogue = window.location.hash === "#catalogue";
if (!showCatalogue) startKeyboard();

createRoot(root).render(
  <StrictMode>{showCatalogue ? <Catalogue /> : <App />}</StrictMode>,
);

// Register after load. A new version waits until the next launch (see serviceWorker.ts).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Offline support is optional; the app still works online without it.
    });
  });
}
