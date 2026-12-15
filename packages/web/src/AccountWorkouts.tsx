import { onlineManager } from "@tanstack/react-query";
import type { RideFileStore } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useAccountFitness } from "./accountFitness.js";
import {
  accountPlanLibrary,
  useAccountPlans,
  useSavePlan,
} from "./accountPlans.js";
import { riderSettings, useCachedSettings } from "./accountSettings.js";
import {
  saveLabel,
  useDeleteWorkout,
  useSavedWorkouts,
  useSaveWorkout,
} from "./accountWorkouts.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { hasRememberedSession, offlineTokenSource } from "./offlineSession.js";
import { fetchAccountRideBests } from "./ridesSync.js";
import { useWeaknessForWorkouts } from "./WeakestArea.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

export function AccountWorkouts(
  props: ComponentProps<typeof WorkoutsScreen> & {
    rideFiles?: RideFileStore | undefined;
  },
) {
  const [token, setToken] = useState<(() => Promise<string | null>) | null>(
    null,
  );
  useEffect(() => {
    if (!accountEnabled()) return;
    void loadAuth()
      .then((a) => {
        if (a.user() !== null) setToken(() => () => a.token());
      })
      .catch(() => {
        if (hasRememberedSession()) setToken(() => offlineTokenSource);
      });
  }, []);
  const saved = useSavedWorkouts(token);
  const save = useSaveWorkout(token);
  const deleteAccount = useDeleteWorkout(token);
  const accountPlans = useAccountPlans(token);
  const savePlan = useSavePlan(token);
  const planLibrary = useMemo(
    () =>
      token && accountPlans
        ? accountPlanLibrary(props.library, accountPlans, (c) =>
            savePlan.mutateAsync(c),
          )
        : props.library,
    [token, accountPlans, props.library, savePlan.mutateAsync],
  );
  const online = useSyncExternalStore(
    onlineManager.subscribe,
    () => onlineManager.isOnline(),
    () => true,
  );
  const account = useCachedSettings();
  const accountDays = useAccountFitness(token);
  const loadRideBests = useMemo(
    () => (token ? fetchAccountRideBests(token) : undefined),
    [token],
  );
  const weakest = useWeaknessForWorkouts({
    library: props.library,
    rideFiles: props.rideFiles,
    account,
    accountDays,
    signedIn: token !== null,
    loadRideBests,
    accountWorkouts: saved ?? [],
    startingForm: riderSettings(props.library, account).startingForm,
  });
  return (
    <WorkoutsScreen
      {...props}
      weakest={weakest}
      planLibrary={planLibrary}
      accountWorkouts={saved ?? []}
      saveNote={token ? saveLabel(online) : null}
      onDeleteAccount={token ? deleteAccount : undefined}
      offline={token !== null && !online}
      onSaved={token ? (w) => save.mutate(w) : () => undefined}
    />
  );
}
