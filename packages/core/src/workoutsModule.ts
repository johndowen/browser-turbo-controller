import {
  createDataEngine,
  type DataEngine,
  type DeviceStore,
  type EngineOptions,
  type Kind,
  type ServerAdapter,
} from "./dataEngine.js";
import { findStarterWorkout } from "./starterWorkouts.js";

export interface WorkoutRecord {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly at: number;
}

export interface RecordsWorkoutClient {
  list(): Promise<readonly WorkoutRecord[]>;
  upload(workout: WorkoutRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

const workoutKind: Kind<WorkoutRecord> = {
  name: "workouts",
  keyOf: (w) => w.id,
  merge: (device, server) => (device.at > server.at ? device : server),
};

export const recordsWorkoutAdapter = (
  client: RecordsWorkoutClient,
): ServerAdapter<WorkoutRecord> => ({
  pull: () => client.list(),
  async push(_kind, workouts) {
    for (const w of workouts) await client.upload(w);
  },
  async delete(_kind, id) {
    if (findStarterWorkout(id)) return;
    await client.remove(id);
  },
});

export const createWorkoutsModule = (options: {
  readonly device: DeviceStore<WorkoutRecord>;
  readonly records: RecordsWorkoutClient;
  readonly engine?: EngineOptions;
}): DataEngine<WorkoutRecord> =>
  createDataEngine(
    workoutKind,
    options.device,
    recordsWorkoutAdapter(options.records),
    options.engine,
  );
