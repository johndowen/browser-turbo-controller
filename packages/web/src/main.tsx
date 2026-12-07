import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App.js";
import { Catalogue } from "./Catalogue.js";
import { CrashBoundary, CrashTest } from "./CrashScreen.js";
import "./tokens.css";
import "./forms.css";
import "./focus.css";
import "./motion.css";
import "./components.css";
import { startKeyboard } from "./confirm.js";
import { initErrorReporting } from "./errorReporting.js";

if (import.meta.env.PROD) {
  initErrorReporting({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    release: __COMMIT_SHA__,
  });
}

const queryClient = new QueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

const showCatalogue = window.location.hash === "#catalogue";
const showCrashTest = __CRASH_TEST__ && window.location.hash === "#crash-test";
if (!showCatalogue) startKeyboard();

createRoot(root).render(
  <StrictMode>
    <CrashBoundary>
      {showCatalogue ? (
        <Catalogue />
      ) : showCrashTest ? (
        <CrashTest />
      ) : (
        <BrowserRouter useTransitions={false}>
          <QueryClientProvider client={queryClient}>
            <App />
          </QueryClientProvider>
        </BrowserRouter>
      )}
    </CrashBoundary>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
