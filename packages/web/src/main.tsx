import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App.js";
import { createAnswerClient, refetchOnFocus } from "./accountAnswers.js";
import { followingAnswerPersister } from "./accountCache.js";
import { loadAuth } from "./auth.js";
import { Catalogue } from "./Catalogue.js";
import { CrashBoundary, CrashTest } from "./CrashScreen.js";
import { SignInGate } from "./SignInGate.js";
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

const queryClient = createAnswerClient(async () => (await loadAuth()).token());
refetchOnFocus();
const persister = followingAnswerPersister();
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
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{ persister, maxAge: Infinity }}
          >
            <SignInGate>
              <App />
            </SignInGate>
          </PersistQueryClientProvider>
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
