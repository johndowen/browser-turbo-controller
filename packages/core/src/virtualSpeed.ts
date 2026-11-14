export interface SpeedModel {
  readonly riderWeight: number;
  readonly bikeMass: number;
  readonly cda: number;
  readonly crr: number;
  readonly airDensity: number;
  readonly drivetrainEfficiency: number;
}

export const DEFAULT_RIDER_WEIGHT = 75;
export const MIN_RIDER_WEIGHT = 30;
export const MAX_RIDER_WEIGHT = 200;

const GRAVITY = 9.80665;

export function speedModel(
  riderWeight: number = DEFAULT_RIDER_WEIGHT,
): SpeedModel {
  return {
    riderWeight,
    bikeMass: 9,
    cda: 0.32,
    crr: 0.004,
    airDensity: 1.2,
    drivetrainEfficiency: 0.975,
  };
}

export function virtualSpeed(power: number, model: SpeedModel): number {
  if (!(power > 0)) return 0;
  const wheelPower = power * model.drivetrainEfficiency;
  const rolling = model.crr * (model.riderWeight + model.bikeMass) * GRAVITY;
  const drag = 0.5 * model.airDensity * model.cda;
  let low = 0;
  let high = 100;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (mid * (rolling + drag * mid * mid) < wheelPower) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}
