import { simulatedHeartRateStrap, simulatedTurbo } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PreRide, type PreRideProps } from "./PreRide.js";
import { createSimulation } from "./RideScreen.js";
import { backFromDevices, openDevices } from "./rideDetour.js";
import {
  createFakeBluetooth,
  installFakeBluetooth,
} from "./testing/fakeWebBluetooth.js";

const props = (over: Partial<PreRideProps> = {}): PreRideProps => ({
  name: "Sweet spot",
  text: "10m 50%",
  ftp: 200,
  sim: createSimulation(0),
  realTurbo: null,
  realStrap: null,
  powerMeter: null,
  useSimulated: false,
  deviceState: (kind) => {
    const device = {
      turbo: over.realTurbo,
      strap: over.realStrap,
      meter: over.powerMeter,
    }[kind];
    return device ? (device.connected ? "connected" : "dropped") : "none";
  },
  speed: 1,
  message: null,
  onBack: () => undefined,
  onOpenDevices: () => undefined,
  onUseSimulated: () => undefined,
  onStart: () => undefined,
  onSpeed: () => undefined,
  onSkip: () => undefined,
  onDevice: () => undefined,
  ...over,
});
const html = (over?: Partial<PreRideProps>) =>
  renderToStaticMarkup(<PreRide {...props(over)} />);

describe("pre-Ride summary", () => {
  it("has no pairing controls and links to Devices when devices are missing", () => {
    const out = html();
    expect(out).not.toMatch(/>Pair|Unpair/);
    expect(out).toContain("Open Devices");
    expect(out).toContain("Not connected");
  });

  it("blocks Start Ride without a Turbo and allows it with a connected or simulated Turbo", () => {
    expect(html()).toMatch(
      /<button[^>]*disabled[^>]*>(<svg.*?<\/svg>)?Start Ride/s,
    );
    expect(html({ realTurbo: simulatedTurbo() })).not.toMatch(
      /disabled=""[^>]*aria-describedby/,
    );
    expect(html({ useSimulated: true })).not.toMatch(
      /disabled=""[^>]*aria-describedby/,
    );
  });
});

describe("device status", () => {
  it("shows a dropped device as Dropped, and wording for the other states", () => {
    const turbo = simulatedTurbo();
    turbo.drop();
    const out = html({ realTurbo: turbo });
    expect(out).toContain('data-status="Dropped"');
    expect(html({ useSimulated: true })).toContain("Simulated");
    expect(html({ realTurbo: simulatedTurbo() })).toContain("Connected");
    expect(html()).toContain("Not connected");
  });
});

describe("returning from Devices", () => {
  it("lands on the same Workout's pre-Ride screen", () => {
    const workout = { name: "Sweet spot", text: "10m 50%" };
    const back = backFromDevices(openDevices({ workout, onDevices: false }));
    expect(back.onDevices).toBe(false);
    expect(back.workout).toBe(workout);
  });
});

describe("1504 pair from the Pre-Ride screen", () => {
  it("1504-S1 an unconnected Turbo offers Reconnect to the latest known one, a connected strap offers none, a new meter offers Pair", () => {
    const strap = simulatedHeartRateStrap();
    Object.defineProperty(strap, "name", { value: "HRM-Pro" });
    const out = html({
      realStrap: strap,
      known: (kind) =>
        kind === "turbo"
          ? [
              { id: "a", name: "KICKR", lastUsed: 1 },
              { id: "b", name: "Neo", lastUsed: 5 },
            ]
          : [],
      onPair: async () => ({ ok: false, message: "no browser" }),
    });
    const rows = out
      .split('<li class="preride-device">')
      .slice(1)
      .map((r) => r.split("</li>")[0] ?? "");
    expect(rows).toHaveLength(3);
    const texts = (row: string) =>
      [...row.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((m) =>
        (m[1] ?? "").replace(/<[^>]*>/g, ""),
      );
    expect(texts(rows[0] ?? "")).toEqual(["Reconnect Neo"]);
    expect(texts(rows[1] ?? "")).toEqual([]);
    expect(rows[1]).toContain("Connected: HRM-Pro");
    expect(texts(rows[2] ?? "")).toEqual(["Pair"]);
    expect(out).toContain("Open Devices");
    expect(out).toContain("Use simulated Turbo");
  });
});

describe("1817 plain Bluetooth wording", () => {
  const MSG =
    "Riding needs a Chromium browser, such as Chrome or Edge, on a computer or Android. This browser cannot connect to a Turbo.";
  const count = (out: string) => out.split(MSG).length - 1;
  const withBluetooth = <T,>(on: boolean, run: () => T): T => {
    const restore = installFakeBluetooth(on ? createFakeBluetooth() : null);
    try {
      return run();
    } finally {
      restore();
    }
  };

  it("1817-S2 the message shows only without Web Bluetooth, no Turbo and no simulated Turbo, and not as an alert", () => {
    const first = withBluetooth(false, () => html());
    expect(count(first)).toBe(1);
    expect(first).not.toMatch(
      /role="alert"[^>]*>[^<]*Riding needs a Chromium browser/,
    );
    expect(
      count(withBluetooth(false, () => html({ useSimulated: true }))),
    ).toBe(0);
    expect(
      count(withBluetooth(false, () => html({ realTurbo: simulatedTurbo() }))),
    ).toBe(0);
    expect(count(withBluetooth(true, () => html()))).toBe(0);
  });

  it("1817-S3 the three Pair buttons are disabled without Web Bluetooth and enabled with it", () => {
    const pairing = { onPair: async () => ({ ok: true }) };
    const buttons = (out: string) =>
      [...out.matchAll(/<button([^>]*)>(?:<svg.*?<\/svg>)?Pair</g)].map(
        (m) => m[1] ?? "",
      );
    const off = buttons(withBluetooth(false, () => html(pairing)));
    const on = buttons(withBluetooth(true, () => html(pairing)));
    expect(off).toHaveLength(3);
    expect(off.filter((a) => a.includes("disabled"))).toHaveLength(3);
    expect(on).toHaveLength(3);
    expect(on.filter((a) => a.includes("disabled"))).toHaveLength(0);
  });
});

it("2271-S3 a rebuilt Workout says so and lists its steps", () => {
  const rebuilt = {
    name: "Imported tempo",
    text: "-5m 50%\n-8m ramp 60-100%",
    ftp: 250,
  };
  const out = html({ ...rebuilt, rebuilt: true });
  expect(out).toContain("Rebuilt from the power recorded on this Ride.");
  const list = /<ol[^>]*aria-label="Steps"[^>]*>(.*?)<\/ol>/.exec(out);
  expect(
    [...(list?.[1] ?? "").matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => m[1]),
  ).toEqual(["5m at 50% of FTP", "8m from 60% to 100% of FTP"]);
  const plain = html(rebuilt);
  expect(plain).not.toContain("Rebuilt from");
  expect(plain).not.toContain('aria-label="Steps"');
});

it("2287-S2 a rebuilt Workout offers the smoothing between the note and the steps", () => {
  const props = {
    name: "Hill repeats",
    text: "-30s 140%\n-30s 100%",
    ftp: 200,
    rebuilt: true,
  };
  const out = html({
    ...props,
    smoothing: {
      seconds: 30,
      choices: [3, 5, 10, 20, 30],
      onPick: () => undefined,
    },
  });
  expect(out).toContain(
    '<fieldset class="preride-smoothing"><legend>Smoothing</legend>',
  );
  const inputs = [...out.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
  expect(inputs).toHaveLength(5);
  for (const i of inputs) {
    expect(i).toContain('type="radio"');
    expect(i).toContain('name="smoothing"');
  }
  const labels = [...out.matchAll(/<label[^>]*>(.*?)<\/label>/g)];
  expect(labels.map((m) => m[1]?.replace(/<input[^>]*>/, ""))).toEqual([
    "3\u00a0s",
    "5\u00a0s",
    "10\u00a0s",
    "20\u00a0s",
    "30\u00a0s",
  ]);
  const checked = labels.filter((m) => /checked/.test(m[1] ?? ""));
  expect(checked).toHaveLength(1);
  expect(checked[0]?.[1]).toContain("30\u00a0s");
  const at = out.indexOf("Smoothing");
  expect(at).toBeGreaterThan(
    out.indexOf("Rebuilt from the power recorded on this Ride."),
  );
  expect(at).toBeLessThan(out.indexOf('aria-label="Steps"'));
  expect(html({ ...props })).not.toContain("Smoothing");
});
