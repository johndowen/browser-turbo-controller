export interface Zone {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
}

export const ZONES: readonly Zone[] = [
  { id: "Z1", name: "Active recovery", colour: "var(--color-zone-1)" },
  { id: "Z2", name: "Endurance", colour: "var(--color-zone-2)" },
  { id: "Z3", name: "Tempo", colour: "var(--color-zone-3)" },
  { id: "Z4", name: "Threshold", colour: "var(--color-zone-4)" },
  { id: "Z5", name: "VO2max", colour: "var(--color-zone-5)" },
  { id: "Z6", name: "Anaerobic", colour: "var(--color-zone-6)" },
  { id: "Z7", name: "Neuromuscular", colour: "var(--color-zone-7)" },
];

export function zoneOf(percentOfFtp: number): number {
  if (percentOfFtp < 56) return 0;
  if (percentOfFtp < 76) return 1;
  if (percentOfFtp < 91) return 2;
  if (percentOfFtp < 106) return 3;
  if (percentOfFtp < 121) return 4;
  if (percentOfFtp < 151) return 5;
  return 6;
}
