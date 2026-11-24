import { useState } from "react";

export interface WorkoutFilterValues {
  source: "all" | "starter" | "mine";
  query: string;
  zone: string | null;
  heartRate: string | null;
  band: string | null;
}

const cleared: WorkoutFilterValues = {
  source: "all",
  query: "",
  zone: null,
  heartRate: null,
  band: null,
};

let session: WorkoutFilterValues = { ...cleared };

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
