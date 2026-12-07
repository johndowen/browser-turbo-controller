import { localDay } from "@turbo/core";
import { type ComponentProps, useEffect, useMemo, useState } from "react";
import { accountEnabled, loadAuth } from "./auth.js";
import { CalendarView } from "./CalendarView.js";
import { useCalendarRange } from "./calendarRange.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { downloadRideFile } from "./ridesSync.js";

const DAY = 86_400_000;

export function AccountCalendar(props: ComponentProps<typeof CalendarView>) {
  const [token, setToken] = useState<(() => Promise<string | null>) | null>(
    null,
  );
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read the outbox when the Calendar refreshes
  useEffect(() => {
    if (!accountEnabled()) return;
    void loadAuth()
      .then((a) => {
        if (a.user() !== null) setToken(() => () => a.token());
      })
      .catch(() => {});
    void indexedDbDeviceStore<unknown>().then(async (d) =>
      setWaiting(
        new Set((await d.outbox.load("rides.outbox")).map((e) => e.id)),
      ),
    );
  }, [props.refreshKey]);
  const [from, to] = useMemo(() => {
    const now = Date.now();
    return [localDay(now - 42 * DAY), localDay(now + 35 * DAY)] as const;
  }, []);
  const range = useCalendarRange(token, from, to, props.refreshKey);
  return (
    <CalendarView
      {...props}
      accountRange={range}
      waitingIds={waiting}
      downloadRide={token ? downloadRideFile(token) : undefined}
    />
  );
}
