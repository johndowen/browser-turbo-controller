export interface RideDetour<W> {
  readonly workout: W | null;
  readonly onDevices: boolean;
}

export const openDevices = <W>(s: RideDetour<W>): RideDetour<W> => ({
  ...s,
  onDevices: s.workout !== null,
});

export const backFromDevices = <W>(s: RideDetour<W>): RideDetour<W> => ({
  ...s,
  onDevices: false,
});
