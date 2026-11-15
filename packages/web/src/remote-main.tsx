import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { pairedSecret, RemotePage } from "./RemotePage.js";
import "./tokens.css";
import "./forms.css";
import "./focus.css";
import "./motion.css";
import "./components.css";
import { handshakeKey } from "./remotePairing.js";
import { handshakeClient, webrtcLink } from "./webrtcLink.js";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

const { secret, fromLink } = pairedSecret(window.location.hash);
if (fromLink)
  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search,
  );

window.addEventListener("hashchange", () => window.location.reload());

const makeLink = (paired: string) =>
  webrtcLink("remote", handshakeClient(handshakeKey(paired)));

createRoot(root).render(
  <StrictMode>
    <RemotePage secret={secret} makeLink={makeLink} />
  </StrictMode>,
);
