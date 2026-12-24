import { onlineManager, useQueryClient } from "@tanstack/react-query";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { rideBestsLoader } from "./accountAnswers.js";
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
import { useWeaknessForWorkouts } from "./WeakestArea.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";
import type { WaitingRides } from "./waitingRides.js";

export function AccountWorkouts(
  props: ComponentProps<typeof WorkoutsScreen> & {
    waiting?: WaitingRides | undefined;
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
  const client = useQueryClient();
  const loadRideBests = useMemo(
    () => (token ? rideBestsLoader(client, token) : undefined),
    [client, token],
  );
  const weakest = useWeaknessForWorkouts({
    library: props.library,
    waiting: props.waiting,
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
      onSaved={token ? (w) => save.mutateAsync(w) : () => Promise.resolve()}
    />
  );
}
