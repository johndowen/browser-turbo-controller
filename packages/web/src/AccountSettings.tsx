import { onlineManager, useQueryClient } from "@tanstack/react-query";
import {
  type ComponentProps,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useAccountFitness } from "./accountFitness.js";
import {
  NEEDS_CONNECTION,
  SETTINGS_KEY,
  useAccountSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { getSyncStatuses, subscribeSyncStatus } from "./syncStatus.js";

export function AccountSettings(props: ComponentProps<typeof SettingsScreen>) {
  const [token, setToken] = useState<(() => Promise<string | null>) | null>(
    null,
  );
  const { loadAccount } = props;
  useEffect(() => {
    if (!loadAccount && !accountEnabled()) return;
    let live = true;
    const check = () =>
      void (loadAccount ?? loadAuth)()
        .then((a) => {
          if (live && a.user() !== null) setToken(() => () => a.token());
        })
        .catch(() => {});
    check();
    window.addEventListener("focus", check);
    return () => {
      live = false;
      window.removeEventListener("focus", check);
    };
  }, [loadAccount]);
  const values = useAccountSettings(token);
  const days = useAccountFitness(token);
  const client = useQueryClient();
  const syncedAt = useSyncExternalStore(
    subscribeSyncStatus,
    () => getSyncStatuses().settings.lastSyncedAt,
    () => null,
  );
  useEffect(() => {
    if (
      syncedAt !== null &&
      (client.getQueryState(SETTINGS_KEY)?.fetchFailureCount ?? 0) > 0
    )
      void client.resetQueries({ queryKey: SETTINGS_KEY });
  }, [syncedAt, client]);
  const save = useSaveSetting(token);
  const online = useSyncExternalStore(
    onlineManager.subscribe,
    () => onlineManager.isOnline(),
    () => onlineManager.isOnline(),
  );
  return (
    <SettingsScreen
      {...props}
      signedIn={token !== null}
      fitnessToday={days?.at(-1)?.fitness ?? null}
      account={{
        values,
        saveNote: values !== undefined && !online ? NEEDS_CONNECTION : null,
        onSave: (key, value) => save.mutate({ key, value }),
        onSaveAsync: async (key, value) => {
          await save.mutateAsync({ key, value });
        },
      }}
    />
  );
}
