import type { DeviceMemory, KnownDevice } from "@turbo/core";

const KEY = "known-devices";

type Stored = Record<string, unknown>;

const isKnown = (value: unknown): value is KnownDevice =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as KnownDevice).id === "string" &&
  typeof (value as KnownDevice).name === "string" &&
  typeof (value as KnownDevice).lastUsed === "number";

/** Reads a kind's entry: a list, or the single device earlier versions stored. */
export function readKnown(entry: unknown): KnownDevice[] {
  return (Array.isArray(entry) ? entry : [entry]).filter(isKnown);
}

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
      return readKnown(read()[kind]);
    },
    remember(kind, device) {
      try {
        const all = read();
        const others = readKnown(all[kind]).filter((d) => d.id !== device.id);
        localStorage.setItem(
          KEY,
          JSON.stringify({ ...all, [kind]: [...others, device] }),
        );
      } catch {
        // Storage is unavailable: nothing is remembered.
      }
    },
    forget(kind, id) {
      try {
        const all = read();
        localStorage.setItem(
          KEY,
          JSON.stringify({
            ...all,
            [kind]: readKnown(all[kind]).filter((d) => d.id !== id),
          }),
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
