import type { SettingValues } from "@turbo/core";
import {
  SETTING_NOT_SAVED,
  type SettingChange,
  type SettingSave,
} from "./accountSettings.js";

export interface SettingsSaverView {
  readonly saving: boolean;
  readonly failure: string | null;
  readonly unsaved: readonly SettingChange[];
}

export function settingsSaver(
  send: (changes: readonly SettingChange[]) => Promise<SettingValues>,
  onUpdate: (
    view: SettingsSaverView,
    saved: SettingValues | null,
  ) => void = () => undefined,
) {
  const pending = new Map<SettingChange["key"], SettingChange>();
  let saving = false;
  let failure: string | null = null;
  const held = new Set<SettingChange>();
  const anyHeld = (): boolean => [...pending.values()].some((c) => held.has(c));

  const view = (): SettingsSaverView => ({
    saving,
    failure,
    unsaved: [...pending.values()],
  });

  const flush = (): void => {
    if (saving) return;
    const sent = [...pending.values()].filter((c) => !held.has(c));
    if (sent.length === 0) return;
    saving = true;
    onUpdate(view(), null);
    send(sent).then(
      (saved) => {
        for (const c of sent)
          if (pending.get(c.key) === c) pending.delete(c.key);
        saving = false;
        if (!anyHeld()) failure = null;
        onUpdate(view(), saved);
        flush();
      },
      (e: unknown) => {
        saving = false;
        for (const c of sent) if (pending.get(c.key) === c) held.add(c);
        failure = e instanceof Error ? e.message : SETTING_NOT_SAVED;
        onUpdate(view(), null);
      },
    );
  };

  return {
    save(changes: readonly SettingSave[], at: number): void {
      for (const c of changes) {
        const next: SettingChange = { key: c.key, value: c.value, at };
        pending.set(c.key, next);
      }
      if (!anyHeld()) failure = null;
      if (saving) onUpdate(view(), null);
      flush();
    },
    retry(): void {
      failure = null;
      held.clear();
      flush();
    },
    view,
  };
}
