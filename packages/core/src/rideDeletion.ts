import {
  type DeletedRides,
  importedServerId,
  markRideDeleted,
  type RideFileStore,
} from "./ridefile.js";
import type { RideServer } from "./rideSync.js";

export interface RideCopies {
  readonly deviceStore: boolean;
  readonly serverRow: boolean;
  readonly serverBlob: boolean;
  readonly deletedRecord: boolean;
}

export interface RideDeletionPort {
  remove(id: string): Promise<{ readonly serverRemoved: boolean }>;
  audit(id: string): Promise<RideCopies>;
}

export interface RideDeletionDeps {
  readonly store: RideFileStore;
  readonly deleted: DeletedRides;
  readonly server?: RideServer | null;
  readonly clearTraces?: (id: string) => void;
}

const serverIds = (id: string) => [id, importedServerId(id)];

export function rideDeletion(deps: RideDeletionDeps): RideDeletionPort {
  return {
    async remove(id) {
      markRideDeleted(deps.deleted, id);
      deps.store.file(id).clear();
      deps.clearTraces?.(id);
      if (!deps.server) return { serverRemoved: false };
      try {
        for (const target of serverIds(id)) await deps.server.remove(target);
        return { serverRemoved: true };
      } catch {
        return { serverRemoved: false };
      }
    },
    async audit(id) {
      const ids = serverIds(id);
      const listed = deps.server ? await deps.server.list() : [];
      const tombstones = deps.server ? await deps.server.deleted() : [];
      let serverBlob = false;
      if (deps.server)
        for (const target of ids)
          if ((await deps.server.download(target)) !== null) serverBlob = true;
      return {
        deviceStore: (await deps.store.ids()).includes(id),
        serverRow: listed.some((r) => ids.includes(r.id)),
        serverBlob,
        deletedRecord:
          ids.some((t) => deps.deleted.has(t)) ||
          ids.some((t) => tombstones.includes(t)),
      };
    },
  };
}

export const deleteConfirmation = (
  rideName: string,
  when: string,
  signedIn: boolean,
): string =>
  `Delete the Ride "${rideName}" from ${when}? It will be removed from this device${
    signedIn
      ? " and from your account on the server"
      : ", and from your account on the server the next time you sign in"
  }, and from the Calendar, Fitness and your coach log. It cannot be recovered. Any copy on intervals.icu stays there: this app does not delete anything on intervals.icu.`;

export const remainingCopiesNote = (intervalsConnected: boolean): string =>
  intervalsConnected
    ? "Deleted. A copy on intervals.icu, if there is one, is still there; delete it on intervals.icu."
    : "Deleted everywhere this app keeps it.";
