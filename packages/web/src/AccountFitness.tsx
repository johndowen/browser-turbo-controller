import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useSyncExternalStore } from "react";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFitness } from "./accountFitness.js";
import { useCachedSettings } from "./accountSettings.js";
import type { CalendarRange } from "./calendarRange.js";
import { FitnessView } from "./FitnessView.js";
import { downloadRideFile } from "./ridesSync.js";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const { token, auth } = useAccountAuth();
  const days = useAccountFitness(token, props.refreshKey);
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const client = useQueryClient();
  const calendarRides = client.getQueryData<CalendarRange>(["calendar"])?.rides;
  const updatedAt = client.getQueryState(["fitness"])?.dataUpdatedAt ?? 0;
  return (
    <FitnessView
      {...props}
      download={props.download ?? (token ? downloadRideFile(token) : undefined)}
      accountRides={props.accountRides ?? calendarRides}
      accountSettings={useCachedSettings()}
      accountDays={days}
      signedIn={auth !== "out"}
      offlineNote={days ? offlineNote(updatedAt, online) : null}
    />
  );
}
