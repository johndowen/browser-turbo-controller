import { describe, expect, it } from "vitest";
import { httpRideServer } from "./rideSync.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("httpRideServer", () => {
  it("sends the token, lists Rides and downloads a file", async () => {
    const seen: string[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      seen.push(`${url} ${new Headers(init?.headers).get("Authorization")}`);
      return String(url).includes("id=")
        ? json({ lines: ["a", "b"] })
        : json({
            rides: [
              {
                id: "r1",
                startedAt: 1,
                durationSeconds: 2,
                load: null,
                source: "power",
                name: "n",
              },
              { id: 5 },
            ],
          });
    };
    const server = httpRideServer("tok", fetcher);
    expect((await server.list()).map((r) => r.id)).toEqual(["r1"]);
    expect(await server.download("r 1")).toEqual(["a", "b"]);
    expect(seen).toEqual([
      "/api/rides Bearer tok",
      "/api/rides?id=r%201 Bearer tok",
    ]);
  });

  it("treats a bad Ride as rejected and an outage as a failure", async () => {
    const ride = {
      id: "r",
      startedAt: 1,
      durationSeconds: 1,
      load: null,
      source: "power",
      name: "n",
      lines: [],
    };
    expect(
      await httpRideServer("t", async () => json({}, 400)).upload(ride),
    ).toBe("rejected");
    await expect(
      httpRideServer("t", async () => json({}, 503)).upload(ride),
    ).rejects.toThrow();
    expect(
      await httpRideServer("t", async () => json({}, 404)).download("x"),
    ).toBeNull();
  });
});
