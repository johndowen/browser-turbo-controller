/**
 * Virtual Speed: the speed of a Ride on a Turbo, which has no wheel to measure,
 * calculated from the Rider's power on a flat road with no wind. Power balances
 * rolling resistance and air drag after drivetrain loss:
 *
 *   power x efficiency = v x (Crr x mass x g + 0.5 x rho x CdA x v^2)
 *
 * The parameters in effect are recorded in the Ride File (like FTP), so a Ride
 * stays reproducible if the assumptions change later.
 */

/** The fixed bike and drag assumptions; only the Rider's weight varies. */
export interface SpeedModel {
  /** Rider weight in kilograms. */
  readonly riderWeight: number;
  readonly bikeMass: number;
  /** Drag area in square metres. */
  readonly cda: number;
  /** Coefficient of rolling resistance. */
  readonly crr: number;
  /** Air density in kg per cubic metre. */
  readonly airDensity: number;
  /** Fraction of the Rider's power that reaches the wheel. */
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

/** Virtual Speed in metres per second for a power in watts. Zero power gives zero speed. */
export function virtualSpeed(power: number, model: SpeedModel): number {
  if (!(power > 0)) return 0;
  const wheelPower = power * model.drivetrainEfficiency;
  const rolling = model.crr * (model.riderWeight + model.bikeMass) * GRAVITY;
  const drag = 0.5 * model.airDensity * model.cda;
  // Required wheel power rises monotonically with speed, so bisect.
  let low = 0;
  let high = 100;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (mid * (rolling + drag * mid * mid) < wheelPower) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}
