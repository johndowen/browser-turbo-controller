import { expect, it } from "vitest";
import { memoryDeviceStore } from "./dataEngine.js";
import { STARTER_WORKOUTS } from "./starterWorkouts.js";
import {
  createWorkoutsModule,
  type RecordsWorkoutClient,
  type WorkoutRecord,
} from "./workoutsModule.js";

const fakeClient = () => {
  const rows = new Map<string, WorkoutRecord>();
  const removed: string[] = [];
  const client: RecordsWorkoutClient = {
    list: async () => [...rows.values()],
    upload: async (w) => void rows.set(w.id, w),
    remove: async (id) => {
      removed.push(id);
      rows.delete(id);
    },
  };
  return { client, rows, removed };
};

const STARTER = STARTER_WORKOUTS[0]?.id ?? "";

it("797-S1 a saved Workout is sent to the account on sync and the later change wins", async () => {
  const api = fakeClient();
  const a = createWorkoutsModule({
    device: memoryDeviceStore<WorkoutRecord>(),
    records: api.client,
  });
  await a.save({ id: "w1", name: "Tempo", text: "5m 100%", at: 1 });
  await a.sync();
  expect(api.rows.get("w1")?.name).toBe("Tempo");
  const b = createWorkoutsModule({
    device: memoryDeviceStore<WorkoutRecord>(),
    records: api.client,
  });
  await b.save({ id: "w1", name: "Older", text: "5m 100%", at: 0 });
  await b.sync();
  expect((await b.list())[0]?.name).toBe("Tempo");
});

it("797-S3 a deleted Workout is removed from the account but a built-in one is not", async () => {
  const api = fakeClient();
  const a = createWorkoutsModule({
    device: memoryDeviceStore<WorkoutRecord>(),
    records: api.client,
  });
  await a.save({ id: "w1", name: "Tempo", text: "5m 100%", at: 1 });
  await a.sync();
  await a.delete("w1");
  expect(api.rows.size).toBe(0);
  await a.delete(STARTER);
  expect(api.removed).toEqual(["w1"]);
});
