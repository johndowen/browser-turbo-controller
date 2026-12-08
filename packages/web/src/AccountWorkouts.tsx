import { onlineManager } from "@tanstack/react-query";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  accountPlanLibrary,
  useAccountPlans,
  useSavePlan,
} from "./accountPlans.js";
import {
  saveLabel,
  useSavedWorkouts,
  useSaveWorkout,
} from "./accountWorkouts.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

export function AccountWorkouts(props: ComponentProps<typeof WorkoutsScreen>) {
  const [token, setToken] = useState<(() => Promise<string | null>) | null>(
    null,
  );
  useEffect(() => {
    if (!accountEnabled()) return;
    void loadAuth()
      .then((a) => {
        if (a.user() !== null) setToken(() => () => a.token());
      })
      .catch(() => {});
  }, []);
  const saved = useSavedWorkouts(token);
  const save = useSaveWorkout(token);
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
  return (
    <WorkoutsScreen
      {...props}
      planLibrary={planLibrary}
      accountWorkouts={saved ?? []}
      saveNote={token ? saveLabel(online) : null}
      onSaved={token ? (w) => save.mutate(w) : () => undefined}
    />
  );
}
