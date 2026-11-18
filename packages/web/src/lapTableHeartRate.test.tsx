import {
  foldRideFile,
  lapTable,
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LapsCard } from "./LapTable.js";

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
});
