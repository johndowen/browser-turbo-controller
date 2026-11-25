// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { foldRideFile, type RideFile, type RideState } from "./ride.js";

export interface RideFileStore {
  ids(): Promise<string[]>;
  read(id: string): Promise<string[]>;
  file(id: string, lines?: readonly string[]): RideFile;
}

export interface DeletedRides {
  has(id: string): boolean;
  add(id: string): void;
}

export function memoryDeletedRides(): DeletedRides {
  const ids = new Set<string>();
  return { has: (id) => ids.has(id), add: (id) => void ids.add(id) };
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
