export const BLUETOOTH_ARGS = ["--enable-features=WebBluetooth"];

const HEART_RATE_SERVICE = "0000180d-0000-1000-8000-00805f9b34fb";
const HEART_RATE_MEASUREMENT = "00002a37-0000-1000-8000-00805f9b34fb";
const CCCD = "00002902-0000-1000-8000-00805f9b34fb";
const ADDRESS = "09:09:09:09:09:09";
const ok = (type, extra) => ({ type, code: 0, ...extra });

export async function simulateHeartRateStrap(browser, page) {
  const radio = await browser.newBrowserCDPSession();
  await radio.send("BluetoothEmulation.enable", {
    state: "powered-on",
    leSupported: true,
  });
  await radio.send("BluetoothEmulation.simulatePreconnectedPeripheral", {
    address: ADDRESS,
    name: "Simulated HR Strap",
    manufacturerData: [],
    knownServiceUuids: [HEART_RATE_SERVICE],
  });
  const { serviceId } = await radio.send("BluetoothEmulation.addService", {
    address: ADDRESS,
    serviceUuid: HEART_RATE_SERVICE,
  });
  const { characteristicId } = await radio.send(
    "BluetoothEmulation.addCharacteristic",
    {
      serviceId,
      characteristicUuid: HEART_RATE_MEASUREMENT,
      properties: { notify: true, read: true },
    },
  );
  await radio.send("BluetoothEmulation.addDescriptor", {
    characteristicId,
    descriptorUuid: CCCD,
  });
  radio.on("BluetoothEmulation.gattOperationReceived", (e) =>
    radio.send(
      "BluetoothEmulation.simulateGATTOperationResponse",
      ok(e.type, { address: e.address }),
    ),
  );
  radio.on("BluetoothEmulation.characteristicOperationReceived", (e) =>
    radio.send(
      "BluetoothEmulation.simulateCharacteristicOperationResponse",
      ok(e.type, { characteristicId: e.characteristicId }),
    ),
  );
  radio.on("BluetoothEmulation.descriptorOperationReceived", (e) =>
    radio.send(
      "BluetoothEmulation.simulateDescriptorOperationResponse",
      ok(e.type, { descriptorId: e.descriptorId }),
    ),
  );
  const chooser = await page.context().newCDPSession(page);
  await chooser.send("DeviceAccess.enable");
  const answered = new Set();
  chooser.on("DeviceAccess.deviceRequestPrompted", (e) => {
    if (answered.has(e.id)) return;
    answered.add(e.id);
    chooser.send("DeviceAccess.selectPrompt", {
      id: e.id,
      deviceId: e.devices[0].id,
    });
  });
}
