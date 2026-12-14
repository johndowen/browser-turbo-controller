import {
  encodeRemoteCommand,
  type Link,
  type LinkState,
  parseRemoteMessage,
  type RemoteCommand,
  type RemoteRideStatus,
} from "@turbo/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, StatusPill } from "./components.js";
import { formatClock } from "./format.js";
import { Icon } from "./icons.js";
import { RemoteCoach } from "./RemoteCoach.js";
import { RemoteMusic } from "./RemoteMusic.js";
import { RemoteReadouts, STALE_AFTER_MS } from "./RemoteReadouts.js";
import { remotePairing, secretFromFragment } from "./remotePairing.js";
import { keepAwake } from "./wakeLock.js";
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
  unreachable: {
    title: "Can't reach your computer",
    text: "Your phone and computer must be on the same Wi-Fi.",
    tone: "idle",
  },
  connected: {
    title: "No Ride in progress",
    text: "Start a Ride on your computer and it shows here.",
    tone: "ok",
  },
};

const SLOW_CONNECT_MS = 8000;

export function RemoteStatus({
  view,
  slow,
  onRetry,
}: {
  view: RemoteView;
  slow: boolean;
  onRetry: () => void;
}) {
  const copy =
    view === "connecting" && slow
      ? {
          title: "Still connecting",
          text: "This is taking a while. It connects by itself when your computer answers.",
          tone: "busy" as const,
        }
      : COPY[view];
  return (
    <Card className="remote-page__status">
      <StatusPill tone={copy.tone}>{copy.title}</StatusPill>
      <p>{copy.text}</p>
      {view === "unreachable" ? (
        <Button onClick={onRetry}>Try again</Button>
      ) : null}
      {view === "not-paired" ? null : (
        <p className="remote-page__note">
          Keep your phone on your computer's Wi-Fi.
        </p>
      )}
    </Card>
  );
}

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

function rideStatusPill(ride: RemoteRideStatus): {
  tone: "idle" | "busy" | "ok";
  title: string;
} {
  if (ride.over) return { tone: "idle", title: "Ride over" };
  if (ride.paused) return { tone: "busy", title: "Paused" };
  return { tone: "ok", title: "Riding" };
}

export function mainAction(ride: RemoteRideStatus): {
  label: "Start" | "Resume" | "Pause";
  command: "resume" | "pause";
  paused: boolean;
} {
  if (ride.waiting) return { label: "Start", command: "resume", paused: true };
  if (ride.paused) return { label: "Resume", command: "resume", paused: true };
  return { label: "Pause", command: "pause", paused: false };
}

export function RemotePage({
  secret,
  makeLink,
}: {
  secret: string | null;
  makeLink: (secret: string) => Link;
}) {
  const [state, setState] = useState<LinkState>("waiting");
  const [ride, setRide] = useState<RemoteRideStatus | null>(null);
  const [outOfDate, setOutOfDate] = useState(false);
  const [stale, setStale] = useState(false);
  const [cantReach, setCantReach] = useState(false);
  const [slow, setSlow] = useState(false);
  const staleTimer = useRef<number | undefined>(undefined);
  const linkRef = useRef<Link | null>(null);
  const heardAt = useRef(0);
  const usable = useRef(false);
  useEffect(() => {
    if (secret === null) return;
    const link = makeLink(secret);
    linkRef.current = link;
    const stop = link.onState((next) => {
      setState(next);
      if (next === "unreachable") setCantReach(true);
      else if (next === "connected") setCantReach(false);
    });
    const stopMessages = link.onMessage((text) => {
      const message = parseRemoteMessage(text);
      if (message.kind === "status") {
        heardAt.current = Date.now();
        setOutOfDate(false);
        setRide(message.status.ride);
        setStale(false);
        window.clearTimeout(staleTimer.current);
        staleTimer.current = window.setTimeout(
          () => setStale(true),
          STALE_AFTER_MS,
        );
      } else if (message.kind === "update-needed") setOutOfDate(true);
    });
    link.connect();
    const leaving = () => link.close();
    const returning = (event: PageTransitionEvent) => {
      if (event.persisted) link.connect();
    };
    const visible = () => {
      if (document.visibilityState !== "visible") return;
      if (heardAt.current === 0) return;
      if (Date.now() - heardAt.current <= STALE_AFTER_MS) return;
      setStale(true);
      link.close();
      link.connect();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pagehide", leaving);
    window.addEventListener("pageshow", returning);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("pageshow", returning);
      window.clearTimeout(staleTimer.current);
      stop();
      stopMessages();
      linkRef.current = null;
      link.close();
    };
  }, [secret, makeLink]);
  useEffect(() => {
    setSlow(false);
    if (state !== "connecting") return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => window.clearTimeout(timer);
  }, [state]);
  const retry = useCallback(() => {
    const link = linkRef.current;
    if (!link) return;
    setCantReach(false);
    link.close();
    link.connect();
  }, []);
  useEffect(() => {
    if (state !== "connected" || secret === null) return;
    return keepAwake(navigator, document).stop;
  }, [state, secret]);
  const send = useCallback(
    (command: RemoteCommand, lap?: number, value?: number) => {
      if (!usable.current) return;
      linkRef.current?.send(encodeRemoteCommand(command, lap, value));
    },
    [],
  );
  let view: RemoteView = state;
  if (secret === null) view = "not-paired";
  else if (cantReach && state !== "connected") view = "unreachable";
  const reconnecting = ride !== null && (state !== "connected" || stale);
  usable.current = !reconnecting;
  if (view === "connected" && outOfDate)
    return (
      <main id="main" tabIndex={-1} className="remote-page" aria-label="Remote">
        <h1>Remote</h1>
        <Card className="remote-page__status">
          <StatusPill tone="busy">Update the page</StatusPill>
          <p>This page is out of date. Close it and open it again to update.</p>
        </Card>
      </main>
    );
  const heartRateStep = ride?.stepKind === "heart-rate" && !ride.over;
  if (ride && !cantReach)
    return (
      <main id="main" tabIndex={-1} className="remote-page" aria-label="Remote">
        <h1>Remote</h1>
        <RemoteReadouts
          readings={reconnecting ? null : ride.readings}
          hold={
            heartRateStep && ride.targetHeartRate !== null
              ? {
                  targetHeartRate: ride.targetHeartRate,
                  state: ride.hold,
                  ceilingWatts: ride.holdLimit ? ride.holdCeilingWatts : null,
                  settleSeconds: ride.holdSettleSeconds,
                }
              : null
          }
        />
        <Card className="remote-page__status">
          <StatusPill tone={reconnecting ? "busy" : rideStatusPill(ride).tone}>
            {reconnecting ? "Reconnecting…" : rideStatusPill(ride).title}
          </StatusPill>
        </Card>
        <Card className="remote-page__step">
          <b>{ride.step?.name ?? "Ride over"}</b>
          {ride.step?.secondsLeft == null ? null : (
            <span>{formatClock(ride.step.secondsLeft)} left</span>
          )}
        </Card>
        <Button
          variant="primary"
          className="remote-page__action"
          disabled={reconnecting || ride.over}
          onClick={() => send(mainAction(ride).command)}
        >
          <Icon name={mainAction(ride).paused ? "play" : "pause"} />
          {mainAction(ride).label}
        </Button>
        <section
          className="remote-page__row"
          aria-label={heartRateStep ? "Target heart rate" : "Intensity"}
        >
          <Button
            disabled={reconnecting || ride.over || !ride.canLower}
            onClick={() => send("lower")}
          >
            {heartRateStep ? "−1 bpm" : "−1%"}
          </Button>
          {heartRateStep ? (
            <output aria-label="Heart-rate Adjustment">
              <span>Adjustment</span>
              <b>
                {ride.heartRateAdjustment > 0 ? "+" : ""}
                {ride.heartRateAdjustment} bpm
              </b>
            </output>
          ) : (
            <output aria-label="Intensity as percent of Target">
              <span>Intensity</span>
              <b>{100 + ride.adjustment}%</b>
            </output>
          )}
          <Button
            disabled={reconnecting || ride.over || !ride.canRaise}
            onClick={() => send("raise")}
          >
            {heartRateStep ? "+1 bpm" : "+1%"}
          </Button>
        </section>
        <section className="remote-page__row">
          <Button
            disabled={reconnecting || ride.over || ride.paused}
            onClick={() => send("skip", ride.lap)}
          >
            <Icon name="skip" />
            Skip step
          </Button>
          <Button
            disabled={reconnecting || ride.over || ride.paused}
            onClick={() => send("lap", ride.lap)}
          >
            <Icon name="lap" />
            Lap
          </Button>
        </section>
        <RemoteMusic
          music={ride.music}
          disabled={reconnecting || ride.over}
          onVolume={(v) => send("volume", undefined, v)}
          onMuted={(m) => send(m ? "mute" : "unmute")}
          onNextSong={() => send("next-song")}
        />
        <RemoteCoach
          coach={ride.coach}
          disabled={reconnecting || ride.over}
          onToggle={(on) => send(on ? "coach-on" : "coach-off")}
          onVolume={(v) => send("coach-volume", undefined, v)}
        />
      </main>
    );
  return (
    <main id="main" tabIndex={-1} className="remote-page" aria-label="Remote">
      <h1>Remote</h1>
      <RemoteStatus view={view} slow={slow} onRetry={retry} />
    </main>
  );
}
