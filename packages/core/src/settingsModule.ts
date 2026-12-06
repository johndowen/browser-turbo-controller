import {
  createDataEngine,
  type DataEngine,
  type DeviceStore,
  type EngineOptions,
  type Kind,
  type ServerAdapter,
} from "./dataEngine.js";
import type { SettingKey } from "./settingsSync.js";

export interface SettingRecord {
  readonly key: SettingKey;
  readonly value: unknown;
  readonly at: number;
}

export interface RecordsSettingClient {
  list(): Promise<readonly SettingRecord[]>;
  upload(setting: SettingRecord): Promise<void>;
}

const settingKind: Kind<SettingRecord> = {
  name: "settings",
  keyOf: (s) => s.key,
  merge: (device, server) => (device.at > server.at ? device : server),
};

export const recordsSettingAdapter = (
  client: RecordsSettingClient,
): ServerAdapter<SettingRecord> => ({
  pull: () => client.list(),
  async push(_kind, settings) {
    for (const s of settings) await client.upload(s);
  },
});

export const createSettingsModule = (options: {
  readonly device: DeviceStore<SettingRecord>;
  readonly records: RecordsSettingClient;
  readonly engine?: EngineOptions;
}): DataEngine<SettingRecord> =>
  createDataEngine(
    settingKind,
    options.device,
    recordsSettingAdapter(options.records),
    options.engine,
  );
