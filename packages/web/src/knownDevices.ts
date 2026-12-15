import type { DeviceMemory, KnownDevice } from "@turbo/core";
import { riderKey } from "./riderSettingsKey.js";

const BASE_KEY = "known-devices";
const KEY = () => riderKey(BASE_KEY);

type Stored = Record<string, unknown>;

const isKnown = (value: unknown): value is KnownDevice =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as KnownDevice).id === "string" &&
  typeof (value as KnownDevice).name === "string" &&
  typeof (value as KnownDevice).lastUsed === "number";

function readKnown(entry: unknown): KnownDevice[] {
  return (Array.isArray(entry) ? entry : [entry]).filter(isKnown);
}

export function localStorageMemory(): DeviceMemory {
  const read = (): Stored => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(KEY()) ?? "{}");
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
          KEY(),
          JSON.stringify({ ...all, [kind]: [...others, device] }),
        );
      } catch {}
    },
    forget(kind, id) {
      try {
        const all = read();
        localStorage.setItem(
          KEY(),
          JSON.stringify({
            ...all,
            [kind]: readKnown(all[kind]).filter((d) => d.id !== id),
          }),
        );
      } catch {}
    },
    clear() {
      try {
        localStorage.removeItem(KEY());
      } catch {}
    },
  };
}
