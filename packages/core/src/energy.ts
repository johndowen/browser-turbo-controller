export type EnergyUnit = "kj" | "kcal" | "both";

export const ENERGY_UNITS: readonly EnergyUnit[] = ["kj", "kcal", "both"];

const KJ_PER_KCAL = 4.184;
const GROSS_EFFICIENCY = 0.22;

export function nextEnergyUnit(unit: EnergyUnit): EnergyUnit {
  return (
    ENERGY_UNITS[(ENERGY_UNITS.indexOf(unit) + 1) % ENERGY_UNITS.length] ?? "kj"
  );
}

export function caloriesFromWorkKj(workKj: number): number {
  return workKj / (KJ_PER_KCAL * GROSS_EFFICIENCY);
}

export const CALORIES_ESTIMATE_NOTE =
  "Calories are an estimate: work in kJ divided by 4.184 and by a 22% cycling efficiency, which matches intervals.icu.";

export function formatEnergy(
  workKj: number,
  unit: EnergyUnit,
): { value: string; unit: string } {
  const kj = String(Math.round(workKj));
  const kcal = String(Math.round(caloriesFromWorkKj(workKj)));
  if (unit === "kcal") return { value: kcal, unit: "kcal (est.)" };
  if (unit === "both")
    return { value: `${kj} / ${kcal}`, unit: "kJ / kcal (est.)" };
  return { value: kj, unit: "kJ" };
}
