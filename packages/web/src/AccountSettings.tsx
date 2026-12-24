import { onlineManager, useQueryClient } from "@tanstack/react-query";
import type { SettingKey } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useAccountFitness } from "./accountFitness.js";
import {
  NEEDS_CONNECTION,
  SETTING_NOT_SAVED,
  SETTINGS_KEY,
  useAccountSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { SettingsScreen } from "./SettingsScreen.js";
import {
  getConnectionSaveFailure,
  subscribeConnectionSaveFailure,
} from "./settingsSync.js";
import { getSyncStatuses, subscribeSyncStatus } from "./syncStatus.js";

const pauseFor = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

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
  const save = useSaveSetting(token, pauseFor);
  const [saveFailure, setSaveFailure] = useState<{
    message: string;
    retry: () => void;
  } | null>(null);
  const saveKey = (key: SettingKey, value: unknown): void => {
    setSaveFailure(null);
    save.mutateAsync({ key, value }).catch((e: unknown) =>
      setSaveFailure({
        message: e instanceof Error ? e.message : SETTING_NOT_SAVED,
        retry: () => saveKey(key, value),
      }),
    );
  };
  const connectionFailure = useSyncExternalStore(
    subscribeConnectionSaveFailure,
    getConnectionSaveFailure,
    () => null,
  );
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
        saveFailure: saveFailure ?? connectionFailure,
        onSave: saveKey,
        onSaveAsync: async (key, value) => {
          try {
            await save.mutateAsync({ key, value });
          } catch (e) {
            if (key === "rideDebrief" || key === "peakOfferDeclined")
              setSaveFailure({
                message: e instanceof Error ? e.message : SETTING_NOT_SAVED,
                retry: () => saveKey(key, value),
              });
            throw e;
          }
        },
      }}
    />
  );
}
