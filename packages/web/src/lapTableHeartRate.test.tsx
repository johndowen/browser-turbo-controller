import {
  foldRideFile,
  heartRateZoneOfBpm,
  lapTable,
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LapsCard, lapDescription } from "./LapTable.js";

function rows() {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "HR",
    text: "Mix\n-2m 60%\n-12m 140bpm",
    ftp: 200,
    thresholdHeartRate: 170,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(141),
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 301; i++) {
    now += 1000;
    result.ride.tick();
  }
  return lapTable(foldRideFile(file.lines()));
}

describe("the Lap table", () => {
  it("shows target heart rate and time on target for a Heart-rate Step's Lap and watts for other Laps", () => {
    const html = renderToStaticMarkup(
      <LapsCard
        rows={rows()}
        open
        onToggle={() => undefined}
        timeLeft={null}
      />,
    );
    expect(html).toContain("140 bpm");
    expect(html).toContain("3:00 on target");
    expect(html).toContain("120 W");
    expect(html.match(/on target/g)).toHaveLength(1);
  });

  it("shows planned and final target for an adjusted Lap, never a range", () => {
    const base = rows()[1];
    if (!base) throw new Error("no lap");
    const adjusted = {
      ...base,
      heartRateTarget: { plannedBpm: 152, finalBpm: 139 },
    };
    const html = renderToStaticMarkup(
      <LapsCard
        rows={[adjusted]}
        open
        onToggle={() => undefined}
        timeLeft={null}
      />,
    );
    expect(html).toContain("152 → 139 bpm");
    expect(html).not.toContain("139–152");
  });

  it("Current Lap header shows the current target and the Heart-rate Zone", () => {
    const row = rows()[1];
    if (!row) throw new Error("no lap");
    expect(lapDescription(row, 2)).toBe("Target 140 bpm · Z2 HR");
    expect(lapDescription(row, 2, 139)).toBe("Target 139 bpm · Z2 HR");
  });

  it("Current Lap header reads Target 158 bpm · Z4 HR after a Z2 HR Step is moved up to 158 bpm", () => {
    const row = rows()[1];
    if (!row) throw new Error("no lap");
    expect(lapDescription(row, heartRateZoneOfBpm(158, 167), 158)).toBe(
      "Target 158 bpm · Z4 HR",
    );
  });

  it("Current Lap header names no Zone with no Threshold Heart Rate", () => {
    const row = rows()[1];
    if (!row) throw new Error("no lap");
    expect(lapDescription(row, null, 158)).toBe("Target 158 bpm");
  });
});

describe("the Lap table average power", () => {
  it("shows each started Lap's average power in watts and a dash for Laps not started or without readings", () => {
    const all = rows();
    const first = all[0];
    if (!first) throw new Error("no lap");
    const withPower = {
      ...first,
      status: "completed" as const,
      averagePower: 123.6,
    };
    const noPower = {
      ...first,
      stepIndex: 5,
      status: "completed" as const,
      averagePower: null,
    };
    const upcoming = {
      ...first,
      stepIndex: 6,
      status: "upcoming" as const,
      averagePower: 150,
    };
    const html = renderToStaticMarkup(
      <LapsCard
        rows={[withPower, noPower, upcoming]}
        open
        onToggle={() => undefined}
        timeLeft={null}
      />,
    );
    expect(html).toContain("Avg W");
    expect(html).toContain(">124<");
    const cells = html.match(/<td class="lap-num">[^<]*<\/td>/g) ?? [];
    expect(cells.filter((c) => c.includes("124"))).toHaveLength(1);
    expect(html).not.toContain(">150<");
  });
});
