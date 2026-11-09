import { connectedDevices, type KnownDevice } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DevicesScreen } from "./DevicesScreen.js";
import { kindStatus } from "./devicesModel.js";

const device = (id: string): KnownDevice => ({ id, name: id, lastUsed: 1 });
const none = () => [] as KnownDevice[];
const search = (stale: KnownDevice[] = []) => ({
  start: () => undefined,
  search: () => undefined,
  needsFreshPair: () => stale,
  help: () => null,
  paused: () => [],
  forget: () => undefined,
  disconnect: () => undefined,
  reconnect: () => undefined,
  remember: () => undefined,
  manual: <T,>(p: () => Promise<T>) => p(),
  stop: () => undefined,
});

describe("Devices tab", () => {
  it("shows not set up, looking for it, and needs a fresh pair", () => {
    const devices = connectedDevices();
    const s = (known: KnownDevice[], stale: KnownDevice[] = []) =>
      kindStatus("strap", {
        devices,
        known: () => known,
        needsFreshPair: () => stale,
      });
    expect(s([]).state).toBe("Not set up");
    expect(s([device("a")]).state).toBe("Looking for it");
    expect(s([device("a")], [device("a")]).state).toBe("Not set up");
    expect(s([device("a")], [device("a")]).needsFreshPair).toHaveLength(1);
  });

  it("shows connected with its name", () => {
    const devices = connectedDevices();
    devices.pairSensor("strap", {
      name: "HRM-Pro",
      connected: true,
    } as never);
    const status = kindStatus("strap", {
      devices,
      known: none,
      needsFreshPair: none,
    });
    expect(status).toMatchObject({
      state: "Connected: HRM-Pro",
      connected: true,
    });
  });

  it("renders the three kinds with Pair buttons and explains missing Web Bluetooth", () => {
    const html = renderToStaticMarkup(
      <DevicesScreen
        devices={connectedDevices()}
        search={search([device("old")])}
        known={() => [device("old")]}
        runManual={(p) => p()}
      />,
    );
    for (const label of ["Turbo", "Heart-rate strap", "Power meter"])
      expect(html).toContain(label);
    expect(html.match(/<button[^>]*type="button"/g)).toHaveLength(6);
    expect(html).toContain("Forget old");
    expect(html).toContain("Pair");
    expect(html).toContain("Needs a fresh pair");
    // No Web Bluetooth in the test environment.
    expect(html).toContain("Chrome or Edge");
    expect(html).toContain("disabled");
  });
});
