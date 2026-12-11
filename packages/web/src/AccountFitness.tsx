import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useSyncExternalStore } from "react";
import { useAccountAuth } from "./accountAuth.js";
import { offlineNote } from "./accountCache.js";
import { useAccountFitness } from "./accountFitness.js";
import { useCachedSettings } from "./accountSettings.js";
import { FitnessView } from "./FitnessView.js";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const { token, auth } = useAccountAuth();
  const days = useAccountFitness(token, props.refreshKey);
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const updatedAt =
    useQueryClient().getQueryState(["fitness"])?.dataUpdatedAt ?? 0;
  return (
    <FitnessView
      {...props}
      accountSettings={useCachedSettings()}
      accountDays={days}
      signedIn={auth !== "out"}
      offlineNote={days ? offlineNote(updatedAt, online) : null}
    />
  );
}
