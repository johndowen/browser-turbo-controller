import { bluetoothLog, type Devices, type KnownDevice } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TRAIL_LINES } from "./BluetoothTrail.js";
import { DevicesScreen } from "./DevicesScreen.js";
import { kindStatus } from "./devicesModel.js";
import { fresh } from "./testDevices.js";
import {
  createFakeBluetooth,
  installFakeBluetooth,
} from "./testing/fakeWebBluetooth.js";

const device = (id: string): KnownDevice => ({ id, name: id, lastUsed: 1 });
const none = () => [] as KnownDevice[];
const withStale = (stale: KnownDevice[]): Devices => {
  const base = fresh();
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(base),
      needsFreshPair: { value: () => stale },
    },
  ) as Devices;
};

describe("Devices tab", () => {
  it("shows not set up, looking for it, and needs a fresh pair", () => {
    const devices = fresh();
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
    const devices = fresh();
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
        devices={withStale([device("old")])}
        known={() => [device("old")]}
        trail={null}
      />,
    );
    for (const label of ["Turbo", "Heart-rate strap", "Power meter"])
      expect(html).toContain(label);
    expect(html.match(/<button[^>]*type="button"/g)).toHaveLength(7);
    expect(html).toContain("0 of 3 paired");
    expect(html).toContain("Before you pair");
    expect(html).toContain("Pair your turbo first");
    expect(html).toContain("Forget old");
    expect(html).toContain("Pair");
    expect(html).toContain("Needs a fresh pair");
    expect(html).toContain("Chrome or Edge");
    expect(html).toContain("disabled");
  });

  const screen = (trail: ReturnType<typeof bluetoothLog> | null) =>
    renderToStaticMarkup(
      <DevicesScreen devices={fresh()} known={none} trail={trail} />,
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
    expect(empty).toContain("0 events");
    expect(empty).toContain("Nothing logged yet.");
    expect(empty).not.toContain("<details open");
    expect(empty).toContain("Download Bluetooth log");
    expect(empty).toContain("Clear log");
  });

  it("shows only the newest 200 lines", () => {
    const log = memoryLog();
    for (let i = 0; i < TRAIL_LINES + 10; i++) log.record("port", `event${i}`);
    const html = screen(log);
    expect(html).toContain(`${TRAIL_LINES + 10} events`);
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

describe("Bluetooth not responding", () => {
  it("replaces the per-kind states with one message and plain steps", () => {
    const base = fresh();
    const down = Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(base),
        adapterUnavailable: { value: () => true },
      },
    ) as Devices;
    const restore = installFakeBluetooth(createFakeBluetooth());
    const html = renderToStaticMarkup(
      <DevicesScreen devices={down} known={none} trail={null} />,
    );
    restore();
    expect(html).toContain("Your computer");
    expect(html).toContain("Bluetooth isn");
    expect(html).toContain("t responding");
    expect(html).toContain("Device Manager");
    expect(html).toContain("Shift");
    expect(html).not.toContain("Not set up");
    expect(html).not.toContain(">Pair<");
  });
});

describe("1505-S1 Devices opened from a Workout", () => {
  it("1505-S1 has one full-size Back to Workout button and no icon Back", () => {
    const html = renderToStaticMarkup(
      <DevicesScreen
        devices={fresh()}
        known={() => []}
        trail={null}
        onBack={() => undefined}
      />,
    );
    const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
    const back = buttons.filter((b) => b.includes("Back to Workout"));
    expect(back).toHaveLength(1);
    expect(back[0]).toContain("btn--block");
    expect(back[0]).not.toContain("btn--compact");
    expect(html).not.toContain('aria-label="Back"');
    const without = renderToStaticMarkup(
      <DevicesScreen devices={fresh()} known={() => []} trail={null} />,
    );
    expect(without).not.toContain("Back to Workout");
  });
});

describe("1817 plain Bluetooth wording", () => {
  it("1817-S1 a browser without Web Bluetooth says plainly that riding needs a Chromium browser", () => {
    const restore = installFakeBluetooth(null);
    try {
      const html = renderToStaticMarkup(
        <DevicesScreen devices={fresh()} known={none} trail={null} />,
      );
      const text = html.replace(/<[^>]*>/g, "");
      expect(
        text.split(
          "Riding needs a Chromium browser, such as Chrome or Edge, on a computer or Android. This browser cannot connect to a Turbo.",
        ).length - 1,
      ).toBe(1);
      expect(text.split("Web Bluetooth").length - 1).toBe(0);
    } finally {
      restore();
    }
  });
});
