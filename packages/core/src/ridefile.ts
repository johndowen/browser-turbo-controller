// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * The Ride File store: where every Ride File lives, one entry per line (ADR
 * 0003 keeps each line as its own IndexedDB record in the browser). Lines are
 * written through as they are appended, and Ride Files are only deleted when
 * the Rider discards the Ride, never automatically.
 */
import { foldRideFile, type RideFile, type RideState } from "./ride.js";

export interface RideFileStore {
  /** The ids of every stored Ride File. */
  ids(): Promise<string[]>;
  /** A stored Ride File's lines, oldest first. */
  read(id: string): Promise<string[]>;
  /**
   * A Ride File whose appends are written through to the store. Pass the lines
   * already stored when reopening one, so new lines follow them.
   */
  file(id: string, lines?: readonly string[]): RideFile;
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

/**
 * The most recently started Ride that never reached Finish, to offer for
 * Resume after a crash. Unreadable Ride Files are skipped, not deleted.
 */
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
