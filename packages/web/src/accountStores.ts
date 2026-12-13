import type { QueryClient } from "@tanstack/react-query";
import {
  type Persister,
  persistQueryClientRestore,
} from "@tanstack/react-query-persist-client";
import type {
  DeviceStore,
  LibraryStore,
  RideFileStore,
  RideUpload,
} from "@turbo/core";
import { answerDbName, answerPersister } from "./accountCache.js";
import { onAccountChange, rememberedAccountId } from "./accountIdentity.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { startRidesSync } from "./ridesSync.js";
import { startConnectionSync } from "./settingsSync.js";
import { indexedDbLibraryStore, indexedDbRideFileStore } from "./storage.js";
import type { RunnerOptions } from "./syncRunner.js";
import { takeOver } from "./takeover.js";

export interface OpenStores {
  readonly area: string | null;
  readonly library: LibraryStore;
  readonly rideFiles: RideFileStore;
  readonly device: DeviceStore<RideUpload>;
  readonly settings: ReturnType<typeof startConnectionSync>;
  readonly rides: ReturnType<typeof startRidesSync>;
}

export interface AccountStoresOptions {
  readonly queryClient: QueryClient;
  readonly onOpen: (stores: OpenStores) => void;
  readonly onError: (e: unknown) => void;
  readonly onWriteError: (e: unknown) => void;
  readonly onApplied: () => void | Promise<void>;
  readonly onLibraryApplied: (stores: OpenStores) => void | Promise<void>;
  readonly sync?: Partial<RunnerOptions>;
  readonly initial?: string | null;
}

export function areaPersister(initial: string | null): Persister & {
  area(id: string | null): void;
} {
  let current = answerPersister(initial ? answerDbName(initial) : undefined);
  return {
    persistClient: (c) => current.persistClient(c),
    restoreClient: () => current.restoreClient(),
    removeClient: () => current.removeClient(),
    area(id) {
      current = answerPersister(id ? answerDbName(id) : undefined);
    },
  };
}

let shared: ReturnType<typeof areaPersister> | null = null;
export const sharedPersister = () =>
  (shared ??= areaPersister(rememberedAccountId()));

export function manageAccountStores(
  o: AccountStoresOptions & { persister?: ReturnType<typeof areaPersister> },
): () => void {
  let generation = 0;
  let open: OpenStores | null = null;
  let live = true;

  const openArea = async (id: string | null) => {
    const mine = ++generation;
    if (open) {
      open.rides.stop();
      open.settings.stop();
      open = null;
    }
    try {
      if (id) await takeOver(id).catch(() => undefined);
      if (mine !== generation) return;
      (o.persister ?? sharedPersister()).area(id);
      for (const q of o.queryClient.getQueryCache().getAll())
        Object.assign(q.state, { data: undefined });
      o.queryClient.clear();
      await persistQueryClientRestore({
        queryClient: o.queryClient,
        persister: answerPersister(id ? answerDbName(id) : undefined),
        maxAge: Infinity,
      });
      const area = id ?? undefined;
      const [library, rideFiles, device] = await Promise.all([
        indexedDbLibraryStore(area),
        indexedDbRideFileStore(o.onWriteError, area),
        indexedDbDeviceStore<RideUpload>(undefined, area),
      ]);
      if (mine !== generation || !live) return;
      let stores: OpenStores | null = null;
      const settings = startConnectionSync({
        ...o.sync,
        store: library,
        onApplied: () => (stores ? o.onLibraryApplied(stores) : undefined),
      });
      const rides = startRidesSync({
        ...o.sync,
        store: rideFiles,
        device,
        onApplied: o.onApplied,
        answers: o.queryClient,
      });
      stores = { area: id, library, rideFiles, device, settings, rides };
      open = stores;
      o.onOpen(stores);
    } catch (e) {
      if (mine === generation) o.onError(e);
    }
  };

  const stopListening = onAccountChange((id) => void openArea(id));
  void openArea(o.initial !== undefined ? o.initial : rememberedAccountId());
  return () => {
    live = false;
    generation++;
    stopListening();
    open?.rides.stop();
    open?.settings.stop();
  };
}
