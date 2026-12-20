import type { StoredWorkout } from "@turbo/core";

export async function sendMissingWorkoutsOnce(options: {
  device: readonly StoredWorkout[];
  account: readonly StoredWorkout[];
  save: (workout: StoredWorkout) => Promise<void>;
  storage: Pick<Storage, "getItem" | "setItem">;
  key: string;
}): Promise<number> {
  const { device, account, save, storage, key } = options;
  if (storage.getItem(key) === "1") return 0;
  const held = new Set(account.map((w) => w.id));
  let sent = 0;
  for (const w of device) {
    if (held.has(w.id)) continue;
    await save({ id: w.id, name: w.name, text: w.text });
    sent += 1;
  }
  storage.setItem(key, "1");
  return sent;
}
