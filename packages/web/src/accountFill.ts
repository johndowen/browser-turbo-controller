import { useEffect, useRef, useState } from "react";
import { fillPass } from "./ridesSync.js";

const RETRY_MS = 30_000;
const KEY = "turbo.fillRideIds";

const known = (): Set<string> | null => {
  try {
    const raw = localStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(list) ? new Set(list.map(String)) : null;
  } catch {
    return null;
  }
};

export function useAccountFill(
  token: (() => Promise<string | null>) | null | undefined,
  rideIds: readonly string[],
) {
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const running = useRef(false);
  const [retry, setRetry] = useState(0);
  const idsKey = rideIds.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: idsKey stands for rideIds
  useEffect(() => {
    if (!token || rideIds.length === 0 || running.current) return;
    const seen = known();
    if (seen && rideIds.every((id) => seen.has(id))) return;
    running.current = true;
    setPending(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    fillPass(token).then(
      (done) => {
        running.current = false;
        if (done) {
          try {
            localStorage.setItem(KEY, JSON.stringify(rideIds));
          } catch {}
          setPending(false);
          setVersion((v) => v + 1);
        } else timer = setTimeout(() => setRetry((r) => r + 1), RETRY_MS);
      },
      () => {
        running.current = false;
        timer = setTimeout(() => setRetry((r) => r + 1), RETRY_MS);
      },
    );
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [token, idsKey, retry]);
  return { pending, version };
}
