import { onlineManager, useQueryClient } from "@tanstack/react-query";
import {
  type ComponentProps,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { offlineNote } from "./accountCache.js";
import { useAccountFitness } from "./accountFitness.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { FitnessView } from "./FitnessView.js";

export type AuthState = "unknown" | "in" | "out";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const [token, setToken] = useState<(() => Promise<string | null>) | null>(
    null,
  );
  const [auth, setAuth] = useState<AuthState>(
    accountEnabled() ? "unknown" : "out",
  );
  useEffect(() => {
    if (!accountEnabled()) return;
    void loadAuth()
      .then((a) => {
        if (a.user() !== null) {
          setToken(() => () => a.token());
          setAuth("in");
        } else setAuth("out");
      })
      .catch(() => setAuth("out"));
  }, []);
  const days = useAccountFitness(token, props.refreshKey);
  const online = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  const updatedAt =
    useQueryClient().getQueryState(["fitness"])?.dataUpdatedAt ?? 0;
  return (
    <FitnessView
      {...props}
      accountDays={days}
      signedIn={auth !== "out"}
      offlineNote={days ? offlineNote(updatedAt, online) : null}
    />
  );
}
