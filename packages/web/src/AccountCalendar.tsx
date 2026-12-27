import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { RIDE_SEND_QUEUE_KEY, type RideSyncState } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  accountRideLoader,
  rideBestsLoader,
  storedRideLoader,
} from "./accountAnswers.js";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFitness } from "./accountFitness.js";
import { useAccountPlanLibrary } from "./accountPlans.js";
import {
  accountSeasonPlan,
  riderSettings,
  useCachedSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { useSavedWorkouts } from "./accountWorkouts.js";
import { accountEnabled } from "./auth.js";
import { CalendarView } from "./CalendarView.js";
import { calendarListRange, useCalendarRange } from "./calendarRange.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import {
  rideSyncStatesThroughRides,
  subscribeUploadQueue,
} from "./ridesSync.js";
import { useWeaknessForWorkouts } from "./WeakestArea.js";

export function AccountCalendar(props: ComponentProps<typeof CalendarView>) {
  const { token, auth } = useAccountAuth();
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  const [waitingDeletions, setWaitingDeletions] = useState(0);
  const [queueTick, setQueueTick] = useState(0);
  const refreshKey = `${String(props.refreshKey)}:${queueTick}`;
  const [heldStates, setHeldStates] = useState<
    ReadonlyMap<string, RideSyncState>
  >(new Map());
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read the uploads when the Calendar refreshes
  useEffect(() => {
    if (!accountEnabled()) return;
    let live = true;
    const read = () =>
      void indexedDbDeviceStore<unknown>().then(
        async (d) => {
          const uploads = await d.outbox.load(RIDE_SEND_QUEUE_KEY);
          if (!live) return;
          setWaiting(new Set(uploads.map((e) => e.id)));
          const deletions = await d.outbox.load("rides.outbox");
          if (!live) return;
          setWaitingDeletions(deletions.length);
          const states = await rideSyncStatesThroughRides();
          if (live) setHeldStates(states);
        },
        () => undefined,
      );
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
  const [from, to] = useMemo(calendarListRange, []);
  const online = useSyncExternalStore(
    onlineManager.subscribe,
    () => onlineManager.isOnline() && navigator.onLine !== false,
  );
  const {
    range,
    shown: accountList,
    retry: onRetryList,
  } = useCalendarRange(
    token,
    from,
    to,
    refreshKey,
    props.justFinishedId,
    auth,
    online,
  );
  const fitnessDays = useAccountFitness(token, refreshKey);
  const accountWorkouts = useSavedWorkouts(token);
  const { library: planLibrary, note: plansNote } = useAccountPlanLibrary(
    props.library,
    token,
    online,
  );
  const client = useQueryClient();
  const bestsLoader = useMemo(
    () => (token ? rideBestsLoader(client, token) : undefined),
    [token, client],
  );
  const syncStates = useMemo(() => {
    if (!accountEnabled()) return undefined;
    return new Map(
      [...heldStates].filter(
        ([id, state]) => state.kind !== "waiting" || waiting.has(id),
      ),
    );
  }, [heldStates, waiting]);
  const updatedAt =
    useQueryClient().getQueryState(["calendar", from, to])?.dataUpdatedAt ?? 0;
  const account = useCachedSettings();
  const seasonPlan = accountSeasonPlan(account);
  const saveSetting = useSaveSetting(token);
  const weakBests = useMemo(
    () =>
      bestsLoader
        ? async () => {
            const all = await bestsLoader();
            return Array.isArray(all) ? all.filter((b) => b?.bests) : null;
          }
        : undefined,
    [bestsLoader],
  );
  const weakest = useWeaknessForWorkouts({
    library: props.library,
    waiting: props.waiting,
    account,
    accountDays: fitnessDays,
    signedIn: token !== null,
    loadRideBests: weakBests,
    accountWorkouts: accountWorkouts ?? [],
    startingForm: riderSettings(props.library, account).startingForm,
    refreshKey,
  });
  return (
    <CalendarView
      {...props}
      refreshKey={refreshKey}
      library={planLibrary}
      plansNote={plansNote}
      accountWorkouts={accountWorkouts ?? []}
      accountRange={range}
      accountList={accountList}
      onRetryList={onRetryList}
      seasonPlan={seasonPlan}
      peakOfferDeclined={account.peakOfferDeclined === true}
      onPeakOfferDecline={async () => {
        await saveSetting.mutateAsync({
          key: "peakOfferDeclined",
          value: true,
        });
      }}
      weakZone={weakest?.profile.weakest?.zoneId}
      accountFitness={auth === "out" ? undefined : { days: fitnessDays }}
      offlineNote={range ? offlineNote(updatedAt, online) : null}
      waitingIds={waiting}
      waitingDeletions={waitingDeletions}
      syncStates={syncStates}
      canRetry={auth === "in"}
      downloadRide={token ? storedRideLoader(client, token) : undefined}
      loadRide={token ? accountRideLoader(client, token) : undefined}
      loadRideBests={bestsLoader}
    />
  );
}
