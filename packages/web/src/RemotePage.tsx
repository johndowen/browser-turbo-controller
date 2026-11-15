import type { Link, LinkState } from "@turbo/core";
import { useEffect, useState } from "react";
import { Card, StatusPill } from "./components.js";
import { remotePairing, secretFromFragment } from "./remotePairing.js";
import "./remote.css";

export type RemoteView = "not-paired" | LinkState;

const COPY: Record<
  RemoteView,
  { title: string; text: string; tone: "idle" | "busy" | "ok" }
> = {
  "not-paired": {
    title: "Not paired",
    text: "On your computer, open Devices, choose Pair a Remote and scan the QR.",
    tone: "idle",
  },
  idle: {
    title: "Waiting for the computer",
    text: "Open Lactic Lair on your computer. This connects by itself.",
    tone: "busy",
  },
  waiting: {
    title: "Waiting for the computer",
    text: "Open Lactic Lair on your computer. This connects by itself.",
    tone: "busy",
  },
  connecting: {
    title: "Connecting",
    text: "Finding your computer on the Wi-Fi.",
    tone: "busy",
  },
  connected: {
    title: "No Ride in progress",
    text: "Start a Ride on your computer and it shows here.",
    tone: "ok",
  },
};

export function pairedSecret(
  hash: string,
  pairing = remotePairing(),
): { secret: string | null; fromLink: boolean } {
  const fromLink = secretFromFragment(hash);
  if (fromLink) {
    pairing.write(fromLink);
    return { secret: fromLink, fromLink: true };
  }
  return { secret: pairing.read(), fromLink: false };
}

export function RemotePage({
  secret,
  makeLink,
}: {
  secret: string | null;
  makeLink: (secret: string) => Link;
}) {
  const [state, setState] = useState<LinkState>("waiting");
  useEffect(() => {
    if (secret === null) return;
    const link = makeLink(secret);
    const stop = link.onState(setState);
    link.connect();
    return () => {
      stop();
      link.close();
    };
  }, [secret, makeLink]);
  const view: RemoteView = secret === null ? "not-paired" : state;
  const copy = COPY[view];
  return (
    <main className="remote-page" aria-label="Remote">
      <h1>Remote</h1>
      <Card className="remote-page__status">
        <StatusPill tone={copy.tone}>{copy.title}</StatusPill>
        <p>{copy.text}</p>
        {view === "not-paired" ? null : (
          <p className="remote-page__note">
            Keep your phone on your computer's Wi-Fi.
          </p>
        )}
      </Card>
    </main>
  );
}
