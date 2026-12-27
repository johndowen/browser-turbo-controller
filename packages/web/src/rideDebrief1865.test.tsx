import { type Analysis, rideFacts } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const mod = await import("./RideDebrief.js").catch(() => undefined);

const bare: unknown = {
  laps: [],
  ridden: null,
  planned: null,
  chart: { time: [], power: [], heartRate: [], target: [] },
};
const isAnalysis = (v: unknown): v is Analysis =>
  typeof v === "object" && v !== null && "laps" in v;
if (!isAnalysis(bare)) throw new Error("fixture");
const facts = rideFacts({
  analysis: bare,
  durability: null,
  newBests: [],
  day: null,
  weakness: null,
});

const run = async (answer: () => Promise<Response>) => {
  const calls: unknown[][] = [];
  const fetcher: typeof fetch = async (...args) => {
    calls.push(args);
    return answer();
  };
  const result = mod
    ? await mod.askDebrief(fetcher, "t", "r1", facts)
    : "missing";
  return { result, calls };
};

describe("1865-S1 askDebrief", () => {
  it("1865-S1 a 200 gives the debrief from one POST", async () => {
    const r = await run(async () =>
      Response.json({ debrief: { summary: "Good.", takeaway: "Easy day." } }),
    );
    expect(r.result).toEqual({ summary: "Good.", takeaway: "Easy day." });
    expect(r.calls).toEqual([
      [
        "/api/coach-debrief",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer t",
            "content-type": "application/json",
          },
          body: JSON.stringify({ rideId: "r1", facts }),
        },
      ],
    ]);
  });
  it("1865-S1 a throwing fetch is sent once", async () => {
    const r = await run(async () => {
      throw new TypeError("offline");
    });
    expect(r.result).toBeNull();
    expect(r.calls).toHaveLength(1);
  });
  it("1865-S1 a 403 is sent once", async () => {
    const r = await run(async () => new Response("{}", { status: 403 }));
    expect(r.result).toBeNull();
    expect(r.calls).toHaveLength(1);
  });
});

describe("1865-S2 shouldAskDebrief", () => {
  it("2119-S2 every Ride with the switch on asks", () => {
    const ask = (rideId: string, switchOn: unknown) =>
      mod ? mod.shouldAskDebrief({ rideId, switchOn }) : "missing";
    expect(ask("r1", true)).toBe(true);
    expect(ask("r1", false)).toBe(false);
    expect(ask("r1", undefined)).toBe(false);
    expect(ask("outdoor:x", true)).toBe(true);
    expect(ask("outdoor:x", false)).toBe(false);
  });
});

describe("1865-S3 DebriefSection", () => {
  it("1865-S3 renders the summary and take-away", () => {
    const html = mod
      ? renderToStaticMarkup(
          <mod.DebriefSection
            debrief={{ summary: "Good.", takeaway: "Easy day." }}
          />,
        )
      : "";
    expect(html).toBe(
      '<section class="ride-debrief" aria-labelledby="ride-debrief-title"><h3 id="ride-debrief-title">Debrief</h3><p>Good.</p><p><strong>Take away:</strong> Easy day.</p></section>',
    );
  });
});
