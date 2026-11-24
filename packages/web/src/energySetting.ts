import { ENERGY_UNITS, type EnergyUnit, formatEnergy } from "@turbo/core";

const STORAGE_KEY = "turbo-energy-unit";

export interface EnergyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const ENERGY_LABELS: Record<EnergyUnit, string> = {
  kj: "Kilojoules",
  kcal: "Calories (estimate)",
  both: "Both",
};

function deviceStorage(): EnergyStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function readEnergyUnit(
  storage: EnergyStorage | null = deviceStorage(),
): EnergyUnit {
  try {
    const v = storage?.getItem(STORAGE_KEY);
    return ENERGY_UNITS.find((u) => u === v) ?? "kj";
  } catch {
    return "kj";
  }
}

export function saveEnergyUnit(
  unit: EnergyUnit,
  storage: EnergyStorage | null = deviceStorage(),
): void {
  try {
    storage?.setItem(STORAGE_KEY, unit);
  } catch {}
}

export function energyText(workKj: number): string {
  const { value, unit } = formatEnergy(workKj, readEnergyUnit());
  return `${value} ${unit}`;
}
