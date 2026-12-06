import { expect, it } from "vitest";
import { memoryDeviceStore } from "./dataEngine.js";
import {
  createSettingsModule,
  type RecordsSettingClient,
  type SettingRecord,
} from "./settingsModule.js";

const fakeClient = () => {
  const rows = new Map<string, SettingRecord>();
  const client: RecordsSettingClient = {
    list: async () => [...rows.values()],
    upload: async (s) => void rows.set(s.key, s),
  };
  return { client, rows };
};

it("settings module: a saved Setting reaches the account and the later change wins", async () => {
  const api = fakeClient();
  const a = createSettingsModule({
    device: memoryDeviceStore<SettingRecord>(),
    records: api.client,
  });
  await a.save({ key: "ftp", value: 250, at: 2 });
  await a.sync();
  expect(api.rows.get("ftp")?.value).toBe(250);
  const b = createSettingsModule({
    device: memoryDeviceStore<SettingRecord>(),
    records: api.client,
  });
  await b.save({ key: "ftp", value: 100, at: 1 });
  await b.sync();
  expect((await b.list())[0]?.value).toBe(250);
});
