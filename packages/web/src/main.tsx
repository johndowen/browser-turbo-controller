import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { Catalogue } from "./Catalogue.js";
import "./tokens.css";
import "./forms.css";
import "./focus.css";
import "./motion.css";
import "./components.css";
import "./prototypeVariants.css";
import { startKeyboard } from "./confirm.js";
import { PrototypeVariantSwitcher } from "./PrototypeVariantSwitcher.js";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

const showCatalogue = window.location.hash === "#catalogue";
if (!showCatalogue) startKeyboard();

createRoot(root).render(
  <StrictMode>
    {showCatalogue ? <Catalogue /> : <App />}
    {import.meta.env.DEV ? <PrototypeVariantSwitcher /> : null}
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
