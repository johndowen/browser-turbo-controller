import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RideSummary, SeasonPlan } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  accountBandsLoader,
  accountBestsLoader,
  durabilityLoader,
  rideBestsLoader,
} from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFill } from "./accountFill.js";
import { fitnessRidesQuery, useAccountFitness } from "./accountFitness.js";
import { useAccountPlans } from "./accountPlans.js";
import {
  SETTINGS_KEY,
  useCachedSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { FitnessView } from "./FitnessView.js";
import { fetchAccountRide } from "./ridesSync.js";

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
    () => (token ? fetchAccountRide(token) : undefined),
    [token],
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
