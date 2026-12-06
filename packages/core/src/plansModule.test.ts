import { expect, it } from "vitest";
import { memoryDeviceStore } from "./dataEngine.js";
import {
  createPlansModule,
  type PlanRecord,
  type RecordsPlanClient,
} from "./plansModule.js";

const fakeClient = () => {
  const rows = new Map<string, PlanRecord>();
  const client: RecordsPlanClient = {
    list: async () => [...rows.values()],
    upload: async (p) => void rows.set(p.date, p),
    remove: async (date) => void rows.delete(date),
  };
  return { client, rows };
};

const plan = (name: string, at: number): PlanRecord => ({
  date: "2026-12-01",
  name,
  text: "5m",
  load: null,
  at,
});

it("plans module: a saved Plan reaches the account, the later change wins, a delete removes it", async () => {
  const api = fakeClient();
  const a = createPlansModule({
    device: memoryDeviceStore<PlanRecord>(),
    records: api.client,
  });
  await a.save(plan("Tempo", 2));
  await a.sync();
  expect(api.rows.get("2026-12-01")?.name).toBe("Tempo");
  const b = createPlansModule({
    device: memoryDeviceStore<PlanRecord>(),
    records: api.client,
  });
  await b.save(plan("Older", 1));
  await b.sync();
  expect((await b.list())[0]?.name).toBe("Tempo");
  await a.delete("2026-12-01");
  expect(api.rows.size).toBe(0);
});
