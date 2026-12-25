import { useQueryClient } from "@tanstack/react-query";
import type { SettingValues } from "@turbo/core";
import {
  createContext,
  type ReactNode,
  useContext,
  useRef,
  useState,
} from "react";
import { refreshAnswers } from "./accountAnswers.js";
import {
  rememberSaved,
  SETTINGS_KEY,
  saveSettingsTogether,
} from "./accountSettings.js";
import { Button } from "./components.js";
import { type SettingsSaverView, settingsSaver } from "./settingsSaver.js";

type Saver = ReturnType<typeof settingsSaver>;
export interface SettingsSaverState {
  readonly view: SettingsSaverView;
  readonly saver: Saver;
}

const SaverContext = createContext<SettingsSaverState | null>(null);

export function useSettingsSaverState(
  token: () => Promise<string | null>,
): SettingsSaverState {
  const client = useQueryClient();
  const [view, setView] = useState<SettingsSaverView>({
    saving: false,
    failure: null,
    unsaved: [],
  });
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const saverRef = useRef<Saver | null>(null);
  if (saverRef.current === null)
    saverRef.current = settingsSaver(
      async (changes) => {
        const t = await tokenRef.current();
        if (!t) throw new Error("Sign in required.");
        const saved = await saveSettingsTogether(fetch, t, changes);
        rememberSaved(client, changes, saved);
        return saved;
      },
      (next, saved: SettingValues | null) => {
        setView(next);
        if (saved === null) return;
        client.setQueryData<SettingValues>(SETTINGS_KEY, (old) => ({
          ...old,
          ...saved,
        }));
        if ("startingForm" in saved) refreshAnswers(client);
      },
    );
  return { view, saver: saverRef.current };
}

export function useSharedSettingsSaver(): SettingsSaverState | null {
  return useContext(SaverContext);
}

export function SettingsSaverProvider({
  token,
  children,
}: {
  token: () => Promise<string | null>;
  children: ReactNode;
}) {
  const state = useSettingsSaverState(token);
  return (
    <SaverContext.Provider value={state}>{children}</SaverContext.Provider>
  );
}

export function SettingsSaveFailure() {
  const shared = useContext(SaverContext);
  if (shared === null || shared.view.failure === null) return null;
  return (
    <>
      <p role="alert" className="msg--error">
        A Settings change was not saved: {shared.view.failure}
      </p>
      <Button onClick={shared.saver.retry}>Try again</Button>
    </>
  );
}
