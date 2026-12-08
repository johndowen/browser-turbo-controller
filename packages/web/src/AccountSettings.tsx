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
