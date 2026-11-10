// Recorded notification bytes shared by the contract suites and the fake Web
// Bluetooth. Not exported from the package index: tests import it through
// "@turbo/core/recordedBytes", so it never reaches the production bundle.

// Recorded Indoor Bike Data notifications: flags 0x0044 (speed present, cadence, power).
// Layout: flags u16, speed u16, cadence u16 (0.5 rpm), power s16.
export const bikeDataFixture = (watts: number, cadence: number): Uint8Array => {
  const bytes = new Uint8Array(8);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x0044, true);
  view.setUint16(2, 2500, true);
  view.setUint16(4, cadence * 2, true);
  view.setInt16(6, watts, true);
  return bytes;
};

/** A Control Point indication: response code 0x80, the request opcode, result 0x01 (success). */
export const controlPointSuccess = (opcode: number): Uint8Array =>
  Uint8Array.from([0x80, opcode, 0x01]);

// Heart Rate Measurement (flags 0x00: u8; 0x01: u16).
export const heartRateFixture = (bpm: number): Uint8Array =>
  Uint8Array.from([0x00, bpm]);

// Cycling Power Measurement (flags u16, power s16).
export const cyclingPowerFixture = (watts: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setInt16(2, watts, true);
  return bytes;
};
