import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RideSummary } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  accountBandsLoader,
  accountBestsLoader,
  accountRideLoader,
  durabilityLoader,
  rideBestsLoader,
} from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFill } from "./accountFill.js";
import { fitnessRidesQuery, useAccountFitness } from "./accountFitness.js";
import { useAccountPlanLibrary, useAccountPlans } from "./accountPlans.js";
import {
  SETTINGS_KEY,
  useCachedSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { useSavedWorkouts } from "./accountWorkouts.js";
import { FitnessView } from "./FitnessView.js";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const { token, auth } = useAccountAuth();
  const days = useAccountFitness(token, props.refreshKey);
  const accountPlans = useAccountPlans(token);
  const accountWorkouts = useSavedWorkouts(token);
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const { library: planLibrary, note: plansNote } = useAccountPlanLibrary(
    props.library,
    token,
    online,
  );
  const client = useQueryClient();
  const save = useSaveSetting(token);
  const saveFtp = async (ftp: number) => {
    await save.mutateAsync({ key: "ftp", value: ftp });
    client.setQueryData(SETTINGS_KEY, (old: object | undefined) => ({
      ...old,
      ftp,
    }));
  };
  const updatedAt = client.getQueryState(["fitness"])?.dataUpdatedAt ?? 0;
  const ridesQuery = useQuery({
    ...fitnessRidesQuery(client, async () => (await token?.()) ?? null, fetch),
    enabled: !!token && auth !== "out",
  });
  const accountRides: readonly RideSummary[] = ridesQuery.data ?? [];
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-fetches the account Rides
  useEffect(() => {
    void client.invalidateQueries(
      { queryKey: ["fitnessRides"] },
      { cancelRefetch: false },
    );
  }, [client, props.refreshKey]);
  const loadRide = useMemo(
    () => (token ? accountRideLoader(client, token) : undefined),
    [client, token],
  );
  const fill = useAccountFill(
    token,
    useMemo(() => accountRides.map((r) => r.id), [accountRides]),
    client,
  );
  const loadRideBests = useMemo(
    () => (token ? rideBestsLoader(client, token) : undefined),
    [client, token],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished fill reads the bests again
  const loadAccountBests = useMemo(
    () => (token ? accountBestsLoader(client, token) : undefined),
    [client, token, fill.version],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished fill reads the bands again
  const loadAccountBands = useMemo(
    () => (token ? accountBandsLoader(client, token) : undefined),
    [client, token, fill.version],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a finished fill reads the figures again
  const loadDurability = useMemo(
    () => (token ? durabilityLoader(client, token) : undefined),
    [client, token, fill.version],
  );
  return (
    <FitnessView
      {...props}
      library={planLibrary}
      plansNote={plansNote}
      loadDurability={loadDurability}
      loadAccountBands={loadAccountBands}
      loadAccountBests={loadAccountBests}
      loadRideBests={loadRideBests}
      fillPending={fill.pending}
      accountRides={accountRides}
      loadRide={loadRide}
      accountWorkouts={accountWorkouts ?? []}
      accountSettings={useCachedSettings()}
      accountDays={days}
      accountPlans={accountPlans}
      saveFtp={saveFtp}
      signedIn={auth !== "out"}
      offlineNote={days ? offlineNote(updatedAt, online) : null}
    />
  );
}
