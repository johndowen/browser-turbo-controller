// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/complexity/noCommaOperator: existing compact style; separate cleanup
// Behaviour tests for Upload to intervals.icu: a fake HTTP post stands in for the service.
import { describe, expect, it } from "vitest";
import {
  exportFit,
  type IntervalsPost,
  intervalsIcuUploader,
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  Ride,
  type RideUploader,
  simulatedHeartRateStrap,
  simulatedTurbo,
  type UploadResult,
  uploadRide,
} from "./index.js";

async function finishedRide(): Promise<string[]> {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Easy",
    text: "-1m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(),
    clock,
    file: store.file("r1"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(100);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return [...(await store.read("r1"))];
}

const CREDS = { athleteId: "i123", apiKey: "secret-key" };
const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

function fakeService(status: number | "offline") {
  const posts: Parameters<IntervalsPost>[0][] = [];
  const post: IntervalsPost = async (req) => {
    posts.push(req);
    if (status === "offline") throw new Error("offline");
    return { status };
  };
  return { posts, uploader: intervalsIcuUploader(post) };
}

const ledger = () => {
  const done = new Set<string>();
  return {
    isUploaded: (id: string) => done.has(id),
    markUploaded: async (id: string) => void done.add(id),
  };
};

describe("intervals.icu uploader", () => {
  it("posts the exported FIT file to the athlete's activities with the API key", async () => {
    const lines = await finishedRide();
    const { posts, uploader } = fakeService(200);
    const result = await uploadRide(
      "r1",
      lines,
      "easy.fit",
      CREDS,
      uploader,
      ledger(),
    );
    expect(result).toEqual({ ok: true });
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe(
      "https://intervals.icu/api/v1/athlete/i123/activities",
    );
    expect(posts[0]!.apiKey).toBe("secret-key");
    expect(posts[0]!.body).toEqual(exportFit(lines));
  });

  it.each([
    [401, "authentication"],
    [403, "authentication"],
    [422, "duplicate"],
    [500, "rejected"],
    ["offline", "network"],
  ] as const)("reports %s as %s with a message", async (status, reason) => {
    const result = await uploadRide(
      "r1",
      await finishedRide(),
      "easy.fit",
      CREDS,
      fakeService(status).uploader,
      ledger(),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe(reason);
      expect(result.message.length).toBeGreaterThan(10);
    }
  });
});

describe("uploadRide", () => {
  it("can be retried after a failure, then marks the Ride uploaded and does not send it twice", async () => {
    const lines = await finishedRide();
    const l = ledger();
    let outcome: UploadResult = {
      ok: false,
      reason: "network",
      message: "down",
    };
    let sent = 0;
    const uploader: RideUploader = { upload: async () => (sent++, outcome) };
    expect(
      (await uploadRide("r1", lines, "a.fit", CREDS, uploader, l)).ok,
    ).toBe(false);
    expect(l.isUploaded("r1")).toBe(false);
    outcome = { ok: true };
    expect(
      (await uploadRide("r1", lines, "a.fit", CREDS, uploader, l)).ok,
    ).toBe(true);
    expect(l.isUploaded("r1")).toBe(true);
    const again = await uploadRide("r1", lines, "a.fit", CREDS, uploader, l);
    expect(again.ok).toBe(false);
    expect(sent).toBe(2);
  });

  it("treats a duplicate reported by intervals.icu as uploaded", async () => {
    const l = ledger();
    await uploadRide(
      "r1",
      await finishedRide(),
      "a.fit",
      CREDS,
      fakeService(422).uploader,
      l,
    );
    expect(l.isUploaded("r1")).toBe(true);
  });

  it("asks for credentials without sending anything when none are saved", async () => {
    const { posts, uploader } = fakeService(200);
    const result = await uploadRide(
      "r1",
      await finishedRide(),
      "a.fit",
      null,
      uploader,
      ledger(),
    );
    expect(result.ok === false && result.reason).toBe("no-credentials");
    expect(posts).toHaveLength(0);
  });
});

describe("intervals.icu credentials in the profile", () => {
  it("persist across a reload, require both fields, and can be cleared", async () => {
    const store = memoryLibraryStore();
    const lib = await Library.open(store, counter());
    expect((await lib.setIntervalsCredentials("i123", "")).ok).toBe(false);
    expect(lib.intervalsCredentials).toBeNull();
    expect((await lib.setIntervalsCredentials(" i123 ", " key ")).ok).toBe(
      true,
    );
    await lib.markUploaded("r1");
    const reloaded = await Library.open(store, counter());
    expect(reloaded.intervalsCredentials).toEqual({
      athleteId: "i123",
      apiKey: "key",
    });
    expect(reloaded.isUploaded("r1")).toBe(true);
    await reloaded.setIntervalsCredentials("", "");
    expect(reloaded.intervalsCredentials).toBeNull();
  });

  it("never appear in a Ride File, FIT export or Workout export", async () => {
    const lib = await Library.open(memoryLibraryStore(), counter());
    await lib.setIntervalsCredentials("i123", "secret-key");
    const created = await lib.create("Easy", "-1m 50%");
    if (!created.ok) throw new Error("save failed");
    const lines = await finishedRide();
    const text = (b: Uint8Array) =>
      Array.from(b, (c) => String.fromCharCode(c)).join("");
    expect(lines.join("\n")).not.toContain("secret-key");
    expect(text(exportFit(lines))).not.toContain("secret-key");
    expect(
      JSON.stringify(Library.exportWorkout(created.workout)),
    ).not.toContain("secret-key");
  });
});
