export const bikeDataFixture = (watts: number, cadence: number): Uint8Array => {
  const bytes = new Uint8Array(8);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x0044, true);
  view.setUint16(2, 2500, true);
  view.setUint16(4, cadence * 2, true);
  view.setInt16(6, watts, true);
  return bytes;
};

export const controlPointSuccess = (opcode: number): Uint8Array =>
  Uint8Array.from([0x80, opcode, 0x01]);

export const heartRateFixture = (bpm: number): Uint8Array =>
  Uint8Array.from([0x00, bpm]);

export const cyclingPowerFixture = (watts: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setInt16(2, watts, true);
  return bytes;
};
