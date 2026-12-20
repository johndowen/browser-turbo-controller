import { onlineManager, useQueryClient } from "@tanstack/react-query";
import type { SeasonPlan } from "@turbo/core";
import { localDay, type RideSummary } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFill } from "./accountFill.js";
import { useAccountFitness } from "./accountFitness.js";
import { useAccountPlans } from "./accountPlans.js";
import {
  SETTINGS_KEY,
  useCachedSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { fetchCalendarRange } from "./calendarRange.js";
import { FitnessView } from "./FitnessView.js";
import {
  fetchAccountBands,
  fetchAccountBests,
  fetchAccountDurability,
  fetchAccountRide,
  fetchAccountRideBests,
} from "./ridesSync.js";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const { token, auth } = useAccountAuth();
  const days = useAccountFitness(token, props.refreshKey);
  const accountPlans = useAccountPlans(token);
  const client = useQueryClient();
  const save = useSaveSetting(token);
  const saveFtp = async (ftp: number) => {
    await save.mutateAsync({ key: "ftp", value: ftp });
    client.setQueryData(SETTINGS_KEY, (old: object | undefined) => ({
      ...old,
      ftp,
    }));
  };
  const saveSeasonPlan = async (seasonPlan: SeasonPlan) => {
    await save.mutateAsync({ key: "seasonPlan", value: seasonPlan });
    client.setQueryData(SETTINGS_KEY, (old: object | undefined) => ({
      ...old,
      seasonPlan,
    }));
  };
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const updatedAt = client.getQueryState(["fitness"])?.dataUpdatedAt ?? 0;
  const [accountRides, setAccountRides] = useState<readonly RideSummary[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-fetches the account Rides
  useEffect(() => {
    if (!token || auth === "out") return;
    const to = Date.now();
    const from = to - 3650 * 86_400_000;
    token()
      .then((t) =>
        t ? fetchCalendarRange(fetch, t, localDay(from), localDay(to)) : null,
      )
      .then((r) => r && setAccountRides(r.rides))
      .catch(() => undefined);
  }, [token, auth, props.refreshKey]);
  const loadRide = useMemo(
    () => (token ? fetchAccountRide(token) : undefined),
    [token],
  );
  const fill = useAccountFill(
    token,
    useMemo(() => accountRides.map((r) => r.id), [accountRides]),
  );
  const loadRideBests = useMemo(
    () => (token ? fetchAccountRideBests(token) : undefined),
    [token],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished fill fetches the bests again
  const loadAccountBests = useMemo(
    () => (token ? fetchAccountBests(token) : undefined),
    [token, fill.version],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished fill fetches the bands again
  const loadAccountBands = useMemo(
    () => (token ? fetchAccountBands(token) : undefined),
    [token, fill.version],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished fill fetches the figures again
  const loadDurability = useMemo(
    () => (token ? fetchAccountDurability(token) : undefined),
    [token, fill.version],
  );
  return (
    <FitnessView
      {...props}
      loadDurability={loadDurability}
      loadAccountBands={loadAccountBands}
      loadAccountBests={loadAccountBests}
      loadRideBests={loadRideBests}
      fillPending={fill.pending}
      accountRides={accountRides}
      loadRide={loadRide}
      accountSettings={useCachedSettings()}
      accountDays={days}
      accountPlans={accountPlans}
      saveFtp={saveFtp}
      saveSeasonPlan={saveSeasonPlan}
      signedIn={auth !== "out"}
      offlineNote={days ? offlineNote(updatedAt, online) : null}
    />
  );
}
