export interface Zone {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
}

export const ZONES: readonly Zone[] = [
  { id: "Z1", name: "Active recovery", colour: "#3d8685" },
  { id: "Z2", name: "Endurance", colour: "#388b42" },
  { id: "Z3", name: "Tempo", colour: "#9a7514" },
  { id: "Z4", name: "Threshold", colour: "#bc641a" },
  { id: "Z5", name: "VO2max", colour: "#d14f4f" },
  { id: "Z6", name: "Anaerobic", colour: "#9b61c9" },
  { id: "Z7", name: "Neuromuscular", colour: "#d63d8f" },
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
