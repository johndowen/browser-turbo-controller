import { onlineManager, useQueryClient } from "@tanstack/react-query";
import type { SettingKey, SettingValues } from "@turbo/core";
import {
  type ComponentProps,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { refreshAnswers } from "./accountAnswers.js";
import { useAccountFitness } from "./accountFitness.js";
import {
  NEEDS_CONNECTION,
  SETTING_NOT_SAVED,
  SETTINGS_KEY,
  saveSettingsTogether,
  useAccountSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { SettingsScreen } from "./SettingsScreen.js";
import { type SettingsSaverView, settingsSaver } from "./settingsSaver.js";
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
  const accountValues = useAccountSettings(token);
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
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const [view, setView] = useState<SettingsSaverView>({
    saving: false,
    failure: null,
    unsaved: [],
  });
  const saverRef = useRef<ReturnType<typeof settingsSaver> | null>(null);
  if (saverRef.current === null)
    saverRef.current = settingsSaver(
      async (changes) => {
        const t = await tokenRef.current?.();
        if (!t) throw new Error("Sign in required.");
        return saveSettingsTogether(fetch, t, changes);
      },
      (next, saved) => {
        setView(next);
        if (saved === null) return;
        client.setQueryData<SettingValues>(SETTINGS_KEY, (old) => ({
          ...old,
          ...saved,
        }));
        if ("startingForm" in saved) refreshAnswers(client);
      },
    );
  const saver = saverRef.current;
  const values = useMemo(() => {
    if (accountValues === undefined) return undefined;
    const laid: SettingValues = { ...accountValues };
    for (const c of view.unsaved) laid[c.key] = c.value;
    return laid;
  }, [accountValues, view.unsaved]);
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
        unsaved: view.unsaved.map((c) => c.key),
        saveFailure:
          view.failure === null
            ? (saveFailure ?? connectionFailure)
            : { message: view.failure, retry: saver.retry },
        onSave: (key, value) => saver.save([{ key, value }], Date.now()),
        onSaveAll: (changes) => saver.save(changes, Date.now()),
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
