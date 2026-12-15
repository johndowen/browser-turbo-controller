import type { FitnessDay } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitnessBody } from "./FitnessView.js";

const mod = await import("./ridesSync.js").catch(() => undefined);

const day = (n: number): FitnessDay => ({
  date: `2030-01-${String(n).padStart(2, "0")}`,
  load: 50,
  fitness: 10,
  fatigue: 10,
  form: 0,
});
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const durations = [
  [5, "5 seconds"],
  [60, "1 minute"],
  [300, "5 minutes"],
  [1200, "20 minutes"],
] as const;
const answer = (uncounted: number) => ({
  bests: durations.map(([seconds, label], k) => ({
    seconds,
    label,
    best:
      k === 0
        ? {
            watts: 412,
            rideId: "far-away",
            startedAt: new Date(2030, 0, 3, 8).getTime(),
            outdoor: false,
          }
        : null,
  })),
  uncounted,
});
const render = (uncounted: number) =>
  renderToStaticMarkup(
    <FitnessBody
      series={Array.from({ length: 20 }, (_, i) => day(i + 1))}
      error={null}
      onStartRide={() => {}}
      accountBests={answer(uncounted)}
    />,
  );

describe("1399 Best power card reads the account", () => {
  it("1399-S3 shows the account best with its date, from one request", async () => {
    const t = text(render(0));
    expect(t).toContain("5 seconds 412 W 3 Jan 2030");
    const requests: string[] = [];
    const fake: typeof fetch = async (url) => {
      requests.push(String(url));
      return Response.json(answer(0));
    };
    const loaded = await mod?.fetchAccountBests(async () => "token", fake)();
    expect(requests).toEqual(["/api/records-rides?bests=1"]);
    expect(loaded?.bests[0]?.best?.rideId).toBe("far-away");
  });
  it("1399-S4 says in one plain line how many Rides could not be counted", () => {
    const t = text(render(3));
    expect(t).toContain("3 Rides could not be counted");
    expect(t).not.toMatch(/download|export/i);
    expect(text(render(0))).not.toContain("could not be counted");
  });
});
