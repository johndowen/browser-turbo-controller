import type { DeviceMemory, KnownDevice } from "@turbo/core";

const KEY = "known-devices";

type Stored = Record<string, KnownDevice[]>;

/** The Known devices in browser local storage. Every read and write tolerates storage being unavailable. */
export function localStorageMemory(): DeviceMemory {
  const read = (): Stored => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      return typeof parsed === "object" && parsed !== null
        ? (parsed as Stored)
        : {};
    } catch {
      return {};
    }
  };
  return {
    list(kind) {
      const list = read()[kind];
      return Array.isArray(list) ? list : [];
    },
    remember(kind, device) {
      try {
        const all = read();
        const others = (all[kind] ?? []).filter((d) => d.id !== device.id);
        localStorage.setItem(
          KEY,
          JSON.stringify({ ...all, [kind]: [...others, device] }),
        );
      } catch {
        // Storage is unavailable: nothing is remembered.
      }
    },
    clear() {
      try {
        localStorage.removeItem(KEY);
      } catch {
        // Storage is unavailable: there is nothing to clear.
      }
    },
  };
}
