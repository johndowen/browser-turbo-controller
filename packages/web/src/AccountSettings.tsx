import { onlineManager } from "@tanstack/react-query";
import {
  type ComponentProps,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  NEEDS_CONNECTION,
  useAccountSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { SettingsScreen } from "./SettingsScreen.js";

export function AccountSettings(props: ComponentProps<typeof SettingsScreen>) {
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
  const values = useAccountSettings(token);
  const save = useSaveSetting(token);
  const online = useSyncExternalStore(
    onlineManager.subscribe,
    () => onlineManager.isOnline(),
    () => onlineManager.isOnline(),
  );
  return (
    <SettingsScreen
      {...props}
      account={{
        values,
        saveNote: values !== undefined && !online ? NEEDS_CONNECTION : null,
        onSave: (key, value) => save.mutate({ key, value }),
      }}
    />
  );
}
