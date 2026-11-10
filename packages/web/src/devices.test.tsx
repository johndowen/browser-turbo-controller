import { bluetoothLog, connectedDevices, type KnownDevice } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TRAIL_LINES } from "./BluetoothTrail.js";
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
        trail={null}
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

  const screen = (trail: ReturnType<typeof bluetoothLog> | null) =>
    renderToStaticMarkup(
      <DevicesScreen
        devices={connectedDevices()}
        search={search()}
        known={none}
        runManual={(p) => p()}
        trail={trail}
      />,
    );
  const buttons = (html: string) => html.match(/<button/g)?.length ?? 0;
  const memoryLog = () => {
    let t = 0;
    return bluetoothLog({
      now: () => t++,
      storage: { getItem: () => null, setItem: () => undefined },
    });
  };

  it("renders the trail collapsed with its count and the empty state", () => {
    const log = memoryLog();
    const empty = screen(log);
    expect(empty).toContain("Bluetooth log (0 events)");
    expect(empty).toContain("Nothing logged yet.");
    expect(empty).not.toContain("<details open");
    expect(empty).toContain("Download Bluetooth log");
    expect(empty).toContain("Clear log");
  });

  it("shows only the newest 200 lines", () => {
    const log = memoryLog();
    for (let i = 0; i < TRAIL_LINES + 10; i++) log.record("port", `event${i}`);
    const html = screen(log);
    expect(html).toContain(`Bluetooth log (${TRAIL_LINES + 10} events)`);
    expect(html).toContain(`event${TRAIL_LINES + 9}`);
    expect(html).not.toContain("event9<");
    expect(html).not.toContain("port event9 ");
    expect(html).toContain("port event10");
  });

  it("with the trail off renders exactly the production buttons", () => {
    const off = screen(null);
    expect(off).not.toContain("Bluetooth log");
    expect(buttons(screen(memoryLog())) - buttons(off)).toBe(2);
  });
});
