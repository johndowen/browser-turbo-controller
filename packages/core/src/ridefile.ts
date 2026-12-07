// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { foldRideFile, type RideFile, type RideState } from "./ride.js";
import type { RideSummaryData } from "./rideSync.js";

export interface RideFileStore {
  ids(): Promise<string[]>;
  read(id: string): Promise<string[]>;
  file(id: string, lines?: readonly string[]): RideFile;
  summary?(id: string): Promise<RideSummaryData | null>;
}

const IMPORTED_PREFIX = "imp_";

export function importedServerId(localId: string): string {
  let a = 0x811c9dc5;
  let b = 5381;
  let c = 0x9747b28c;
  for (let i = 0; i < localId.length; i++) {
    const code = localId.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) ^ code) >>> 0;
    c = Math.imul(c ^ code, 0x85ebca6b) >>> 0;
    c = (c ^ (c >>> 13)) >>> 0;
  }
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  return `${IMPORTED_PREFIX}${hex(a)}${hex(b)}${hex(c)}`;
}

export const isImportedServerId = (id: string): boolean =>
  id.startsWith(IMPORTED_PREFIX);

export interface DeletedRides {
  has(id: string): boolean;
  add(id: string): void;
  all(): readonly string[];
}

export const isRideDeleted = (deleted: DeletedRides, id: string): boolean =>
  deleted.has(id) || deleted.has(importedServerId(id));

export function markRideDeleted(deleted: DeletedRides, id: string): void {
  deleted.add(id);
  deleted.add(importedServerId(id));
}

export function memoryDeletedRides(): DeletedRides {
  const ids = new Set<string>();
  return {
    has: (id) => ids.has(id),
    add: (id) => void ids.add(id),
    all: () => [...ids],
  };
}

export function memoryRideFileStore(): RideFileStore {
  const files = new Map<string, string[]>();
  return {
    ids: async () => [...files.keys()],
    read: async (id) => [...(files.get(id) ?? [])],
    file(id, initial = []) {
      let lines = [...initial];
      return {
        append(line) {
          lines.push(line);
          files.set(id, [...(files.get(id) ?? []), line]);
        },
        lines: () => lines,
        clear() {
          lines = [];
          files.delete(id);
        },
      };
    },
  };
}

export interface InterruptedRide {
  readonly id: string;
  readonly lines: readonly string[];
  readonly state: RideState;
}

export async function findInterruptedRide(
  store: RideFileStore,
): Promise<InterruptedRide | null> {
  let found: (InterruptedRide & { started: number }) | null = null;
  for (const id of await store.ids()) {
    const lines = await store.read(id);
    let state: RideState;
    let started: number;
    try {
      state = foldRideFile(lines);
      started = (
        JSON.parse(lines.find((l) => l.trim() !== "")!) as { ts: number }
      ).ts;
    } catch {
      continue;
    }
    if (state.phase === "finished") continue;
    if (!found || started > found.started)
      found = { id, lines, state, started };
  }
  return found && { id: found.id, lines: found.lines, state: found.state };
}
