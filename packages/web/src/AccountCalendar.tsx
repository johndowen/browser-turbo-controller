import { onlineManager, useQueryClient } from "@tanstack/react-query";
import {
  localDay,
  RIDE_UPLOAD_TIMES_KEY,
  RIDE_UPLOADS_KEY,
  type RideSyncState,
  type SeasonPlan,
} from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { rideBestsLoader } from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFitness } from "./accountFitness.js";
import {
  accountPlanLibrary,
  useAccountPlans,
  useSavePlan,
} from "./accountPlans.js";
import {
  accountSeasonPlan,
  SETTINGS_KEY,
  useCachedSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { useSavedWorkouts } from "./accountWorkouts.js";
import { accountEnabled } from "./auth.js";
import { CalendarView } from "./CalendarView.js";
import { useCalendarRange } from "./calendarRange.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import {
  fetchAccountRide,
  fetchStoredRide,
  rideSyncStatesThroughRides,
  subscribeUploadQueue,
} from "./ridesSync.js";

const DAY = 86_400_000;
const WHOLE_HISTORY_DAYS = 36_500;

export function AccountCalendar(props: ComponentProps<typeof CalendarView>) {
  const { token, auth } = useAccountAuth();
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  const [queueTick, setQueueTick] = useState(0);
  const refreshKey = `${String(props.refreshKey)}:${queueTick}`;
  const [heldStates, setHeldStates] = useState<
    ReadonlyMap<string, RideSyncState>
  >(new Map());
  const [uploadTimes, setUploadTimes] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read the uploads when the Calendar refreshes
  useEffect(() => {
    if (!accountEnabled()) return;
    let live = true;
    const read = () =>
      void indexedDbDeviceStore<unknown>().then(async (d) => {
        const [uploads, times] = await Promise.all([
          d.outbox.load(RIDE_UPLOADS_KEY),
          d.outbox.load(RIDE_UPLOAD_TIMES_KEY),
        ]);
        if (!live) return;
        setWaiting(new Set(uploads.map((e) => e.id)));
        setUploadTimes(new Map(times.map((e) => [e.id, e.failures])));
        const states = await rideSyncStatesThroughRides();
        if (live) setHeldStates(states);
      });
    read();
    const off = subscribeUploadQueue(() => {
      setQueueTick((t) => t + 1);
      read();
    });
    return () => {
      live = false;
      off();
    };
  }, [props.refreshKey]);
  const [from, to] = useMemo(() => {
    const now = Date.now();
    return [
      localDay(now - WHOLE_HISTORY_DAYS * DAY),
      localDay(now + 35 * DAY),
    ] as const;
  }, []);
  const range = useCalendarRange(token, from, to, refreshKey);
  const fitnessDays = useAccountFitness(token, refreshKey);
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const accountPlans = useAccountPlans(token);
  const savePlan = useSavePlan(token);
  const accountWorkouts = useSavedWorkouts(token);
  const planLibrary = useMemo(
    () =>
      token && accountPlans
        ? accountPlanLibrary(props.library, accountPlans, (c) =>
            savePlan.mutateAsync(c),
          )
        : props.library,
    [token, accountPlans, props.library, savePlan.mutateAsync],
  );
  const client = useQueryClient();
  const bestsLoader = useMemo(
    () => (token ? rideBestsLoader(client, token) : undefined),
    [token, client],
  );
  const syncStates = useMemo(() => {
    if (!accountEnabled()) return undefined;
    return new Map(
      [...heldStates]
        .filter(([id, state]) => state.kind !== "waiting" || waiting.has(id))
        .map(([id, state]): [string, RideSyncState] => [
          id,
          auth === "out" && state.kind === "waiting"
            ? { kind: "notSignedIn" }
            : state,
        ]),
    );
  }, [heldStates, auth, waiting]);
  const updatedAt =
    useQueryClient().getQueryState(["calendar", from, to])?.dataUpdatedAt ?? 0;
  const seasonPlan = accountSeasonPlan(useCachedSettings());
  const save = useSaveSetting(token);
  const saveSeasonPlan = async (plan: SeasonPlan) => {
    await save.mutateAsync({ key: "seasonPlan", value: plan });
    client.setQueryData(SETTINGS_KEY, (old: object | undefined) => ({
      ...old,
      seasonPlan: plan,
    }));
  };
  return (
    <CalendarView
      {...props}
      refreshKey={refreshKey}
      library={planLibrary}
      accountWorkouts={accountWorkouts ?? []}
      accountRange={range}
      seasonPlan={seasonPlan}
      saveSeasonPlan={saveSeasonPlan}
      accountFitness={auth === "out" ? undefined : { days: fitnessDays }}
      offlineNote={range ? offlineNote(updatedAt, online) : null}
      waitingIds={waiting}
      syncStates={syncStates}
      canRetry={auth === "in"}
      uploadTimes={uploadTimes}
      downloadRide={token ? fetchStoredRide(token) : undefined}
      loadRide={token ? fetchAccountRide(token) : undefined}
      loadRideBests={bestsLoader}
    />
  );
}
