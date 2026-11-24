import { useState } from "react";

export type Source = "all" | "starter" | "mine";

export interface WorkoutFilterValues {
  source: Source;
  query: string;
  zone: string | null;
  heartRate: string | null;
  band: string | null;
}

export const CLEARED_FILTERS: WorkoutFilterValues = {
  source: "all",
  query: "",
  zone: null,
  heartRate: null,
  band: null,
};

let session: WorkoutFilterValues = { ...CLEARED_FILTERS };

export function useSessionFilter<K extends keyof WorkoutFilterValues>(
  key: K,
  initial?: WorkoutFilterValues[K],
): [WorkoutFilterValues[K], (value: WorkoutFilterValues[K]) => void] {
  const [value, setValue] = useState<WorkoutFilterValues[K]>(
    initial === undefined ? session[key] : initial,
  );
  return [
    value,
    (next) => {
      session = { ...session, [key]: next };
      setValue(next);
    },
  ];
}
