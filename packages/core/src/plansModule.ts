import {
  createDataEngine,
  type DataEngine,
  type DeviceStore,
  type EngineOptions,
  type Kind,
  type ServerAdapter,
} from "./dataEngine.js";

export interface PlanRecord {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
  readonly at: number;
}

export interface RecordsPlanClient {
  list(): Promise<readonly PlanRecord[]>;
  upload(plan: PlanRecord): Promise<void>;
  remove(date: string): Promise<void>;
}

const planKind: Kind<PlanRecord> = {
  name: "plans",
  keyOf: (p) => p.date,
  merge: (device, server) => (device.at > server.at ? device : server),
};

export const recordsPlanAdapter = (
  client: RecordsPlanClient,
): ServerAdapter<PlanRecord> => ({
  pull: () => client.list(),
  async push(_kind, plans) {
    for (const p of plans) await client.upload(p);
  },
  async delete(_kind, date) {
    await client.remove(date);
  },
});

export const createPlansModule = (options: {
  readonly device: DeviceStore<PlanRecord>;
  readonly records: RecordsPlanClient;
  readonly engine?: EngineOptions;
}): DataEngine<PlanRecord> =>
  createDataEngine(
    planKind,
    options.device,
    recordsPlanAdapter(options.records),
    options.engine,
  );
