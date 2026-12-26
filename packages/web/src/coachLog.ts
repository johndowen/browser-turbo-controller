export interface CoachLogStorage {
  removeItem(key: string): void;
}

export function clearKeptCoachLog(
  storage: CoachLogStorage,
  area: string | null,
): void {
  storage.removeItem("turbo-coach-log");
  if (area !== null) storage.removeItem(`turbo-coach-log@${area}`);
}
