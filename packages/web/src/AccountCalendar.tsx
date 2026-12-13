import { onlineManager, useQueryClient } from "@tanstack/react-query";
import type { DeviceStore } from "@turbo/core";
import { localDay, RIDE_UPLOAD_TIMES_KEY, RIDE_UPLOADS_KEY } from "@turbo/core";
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
import {
  accountPlanLibrary,
  useAccountPlans,
  useSavePlan,
} from "./accountPlans.js";
import { useSavedWorkouts } from "./accountWorkouts.js";
import { accountEnabled } from "./auth.js";
import { CalendarView } from "./CalendarView.js";
import { useCalendarRange } from "./calendarRange.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { downloadRideFile } from "./ridesSync.js";

const DAY = 86_400_000;

export function AccountCalendar({
  device,
  ...props
}: ComponentProps<typeof CalendarView> & {
  device?: DeviceStore<unknown> | null;
}) {
  const { token, auth } = useAccountAuth();
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  const [uploadTimes, setUploadTimes] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read the uploads when the Calendar refreshes
  useEffect(() => {
    if (!accountEnabled()) return;
    if (device === null) return;
    let live = true;
    void (
      device ? Promise.resolve(device) : indexedDbDeviceStore<unknown>()
    ).then(async (d) => {
      const [uploads, times] = await Promise.all([
        d.outbox.load(RIDE_UPLOADS_KEY),
        d.outbox.load(RIDE_UPLOAD_TIMES_KEY),
      ]);
      if (!live) return;
      setWaiting(new Set(uploads.map((e) => e.id)));
      setUploadTimes(new Map(times.map((e) => [e.id, e.failures])));
    });
    return () => {
      live = false;
    };
  }, [props.refreshKey, device]);
  const [from, to] = useMemo(() => {
    const now = Date.now();
    return [localDay(now - 42 * DAY), localDay(now + 35 * DAY)] as const;
  }, []);
  const range = useCalendarRange(token, from, to, props.refreshKey);
  const fitnessDays = useAccountFitness(token, props.refreshKey);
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
  const updatedAt =
    useQueryClient().getQueryState(["calendar", from, to])?.dataUpdatedAt ?? 0;
  return (
    <CalendarView
      {...props}
      library={planLibrary}
      accountWorkouts={accountWorkouts ?? []}
      accountRange={range}
      accountFitness={auth === "out" ? undefined : { days: fitnessDays }}
      offlineNote={range ? offlineNote(updatedAt, online) : null}
      waitingIds={waiting}
      uploadTimes={uploadTimes}
      downloadRide={token ? downloadRideFile(token) : undefined}
    />
  );
}
