export interface Zone {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
}

/** The fixed 7-zone Coggan model, shared by the Workout editor and Analysis. */
export const ZONES: readonly Zone[] = [
  { id: "Z1", name: "Active recovery", colour: "#4aa3a2" },
  { id: "Z2", name: "Endurance", colour: "#3f9d4a" },
  { id: "Z3", name: "Tempo", colour: "#d6a21c" },
  { id: "Z4", name: "Threshold", colour: "#d9731e" },
  { id: "Z5", name: "VO2max", colour: "#cc3b3b" },
  { id: "Z6", name: "Anaerobic", colour: "#8e4dc2" },
  { id: "Z7", name: "Neuromuscular", colour: "#d94a96" },
];

/**
 * Zone index (0 = Z1 ... 6 = Z7) for a power given as a percentage of FTP.
 * Upper bounds: Z1 up to 55, Z2 to 75, Z3 to 90, Z4 to 105, Z5 to 120, Z6 to 150.
 */
export function zoneOf(percentOfFtp: number): number {
  if (percentOfFtp < 56) return 0;
  if (percentOfFtp < 76) return 1;
  if (percentOfFtp < 91) return 2;
  if (percentOfFtp < 106) return 3;
  if (percentOfFtp < 121) return 4;
  if (percentOfFtp < 151) return 5;
  return 6;
}
