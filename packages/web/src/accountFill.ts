import type { QueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { incompleteLoader, staleRideAnswers } from "./accountAnswers.js";
import { fetchIncompleteCount, fillPass } from "./ridesSync.js";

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
  client?: QueryClient,
) {
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const running = useRef(false);
  const [retry, setRetry] = useState(0);
  const idsKey = rideIds.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: idsKey stands for rideIds
  useEffect(() => {
    if (!token || rideIds.length === 0 || running.current) return;
    running.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const again = () => {
      timer = setTimeout(() => setRetry((r) => r + 1), RETRY_MS);
    };
    (client ? incompleteLoader(client, token)() : fetchIncompleteCount(token))
      .then((count) => {
        if (gone) {
          running.current = false;
          return null;
        }
        const seen = known();
        const unseen = !(seen && rideIds.every((id) => seen.has(id)));
        if (count === null ? !unseen : count === 0) {
          running.current = false;
          return null;
        }
        setPending(true);
        return fillPass(token);
      })
      .then(
        (done) => {
          if (done === null) return;
          running.current = false;
          if (done) {
            try {
              localStorage.setItem(KEY, JSON.stringify(rideIds));
            } catch {}
            if (client) staleRideAnswers(client);
            setPending(false);
            setVersion((v) => v + 1);
          } else again();
        },
        () => {
          running.current = false;
          again();
        },
      );
    return () => {
      gone = true;
      if (timer) clearTimeout(timer);
    };
  }, [token, idsKey, retry]);
  return { pending, version };
}
