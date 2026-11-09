/** What App shows while a Workout's pre-Ride screen is open. */
export interface RideDetour<W> {
  /** The Workout being prepared, or null when none is. */
  readonly workout: W | null;
  /** True while the Rider is on Devices, reached from the pre-Ride screen. */
  readonly onDevices: boolean;
}

/** Following the link keeps the Workout, so Back can return to it. */
export const openDevices = <W>(s: RideDetour<W>): RideDetour<W> => ({
  ...s,
  onDevices: s.workout !== null,
});

/** Back from Devices lands on the same Workout's pre-Ride screen, not the Library. */
export const backFromDevices = <W>(s: RideDetour<W>): RideDetour<W> => ({
  ...s,
  onDevices: false,
});
