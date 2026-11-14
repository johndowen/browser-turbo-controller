// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import {
  type RidePhase,
  screenWakeLock,
  type WakeLockPort,
  wantsWakeLock,
} from "@turbo/core";
import { useEffect, useRef, useState } from "react";

function browserWakeLock(): WakeLockPort | null {
  if (!("wakeLock" in navigator)) return null;
  return { request: () => navigator.wakeLock.request("screen") };
}

export function useScreenWakeLock(
  phase: RidePhase | null,
  onError: (message: string) => void,
): void {
  const report = useRef(onError);
  report.current = onError;
  const lock = useRef<ReturnType<typeof screenWakeLock> | null>(null);
  lock.current ??= screenWakeLock(browserWakeLock(), (message) =>
    report.current(message),
  );
  const wanted = wantsWakeLock(phase);

  useEffect(() => {
    const current = lock.current!;
    current.update(wanted);
    const onVisible = () => {
      if (document.visibilityState === "visible") current.update(wanted);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [wanted]);

  useEffect(() => () => lock.current?.update(false), []);
}

const inFront = () =>
  document.visibilityState === "visible" && document.hasFocus();

export function useTabInFront(): boolean {
  const [front, setFront] = useState(inFront);
  useEffect(() => {
    const update = () => setFront(inFront());
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return front;
}
