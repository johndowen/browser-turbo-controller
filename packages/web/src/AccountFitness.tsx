import { onlineManager, useQueryClient } from "@tanstack/react-query";
import type { RideSummary } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFitness } from "./accountFitness.js";
import { useCachedSettings } from "./accountSettings.js";
import { fetchCalendarRange } from "./calendarRange.js";
import { FitnessView } from "./FitnessView.js";
import { downloadRideFile } from "./ridesSync.js";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const { token, auth } = useAccountAuth();
  const days = useAccountFitness(token, props.refreshKey);
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const updatedAt =
    useQueryClient().getQueryState(["fitness"])?.dataUpdatedAt ?? 0;
  const [accountRides, setAccountRides] = useState<readonly RideSummary[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-fetches the account Rides
  useEffect(() => {
    if (!token || auth === "out") return;
    const ymd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const to = new Date();
    const from = new Date(to.getTime() - 48 * 86_400_000);
    token()
      .then((t) =>
        t ? fetchCalendarRange(fetch, t, ymd(from), ymd(to)) : null,
      )
      .then((r) => r && setAccountRides(r.rides))
      .catch(() => undefined);
  }, [token, auth, props.refreshKey]);
  const downloadRide = useMemo(
    () => (token ? downloadRideFile(token) : undefined),
    [token],
  );
  return (
    <FitnessView
      {...props}
      accountRides={accountRides}
      downloadRide={downloadRide}
      accountSettings={useCachedSettings()}
      accountDays={days}
      signedIn={auth !== "out"}
      offlineNote={days ? offlineNote(updatedAt, online) : null}
    />
  );
}
