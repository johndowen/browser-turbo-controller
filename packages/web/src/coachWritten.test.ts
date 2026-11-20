import { memoryRideFile, Ride, simulatedTurbo } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { clipVoice } from "./coachClips.js";
import { type CoachVoice, createCoachSpeaker } from "./coachSpeaker.js";

function ride(text: string) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  turbo.setPower(200);
  return {
    ride: result.ride,
    run(n: number, each: () => void) {
      for (let i = 0; i < n; i++) {
        now += 1000;
        result.ride.tick();
        each();
      }
    },
  };
}

describe("written Coach cues on the Ride screen seam", () => {
  const STOCK = "Stock line for the clip";
  const sinks = () => {
    const builtIn: string[] = [];
    const clips: string[] = [];
    const fallback: CoachVoice = {
      speak: (text, _v, onDone) => {
        builtIn.push(text);
        onDone(true);
      },
      cancel: () => undefined,
    };
    const voice = clipVoice(
      {
        get: (text) =>
          text === STOCK ? new Blob(["a"], { type: "audio/mpeg" }) : null,
      },
      {
        play: (_clip, _v, onDone) => {
          clips.push("clip");
          onDone(true);
          return { stop: () => undefined };
        },
      },
      fallback,
    );
    return { voice, builtIn, clips };
  };

  it("speaks the Rider's own words with built-in speech, at the scripted second", () => {
    const { voice, builtIn } = sinks();
    const speaker = createCoachSpeaker(voice, { duckMusic: () => undefined });
    const r = ride('-4m 100%\n> after 40s "Smooth legs"');
    const at: number[] = [];
    r.run(60, () => {
      const cue = speaker.tick({
        on: true,
        volume: 1,
        state: r.ride.state,
        over: false,
      });
      if (cue?.text === "Smooth legs") at.push(r.ride.state.workoutSeconds);
    });
    expect(builtIn).toContain("Smooth legs");
    expect(at).toEqual([40]);
  });

  it("says nothing written while the Coach is off", () => {
    const { voice, builtIn } = sinks();
    const speaker = createCoachSpeaker(voice, { duckMusic: () => undefined });
    const r = ride('-4m 100%\n> start "Hi"');
    r.run(30, () => {
      speaker.tick({ on: false, volume: 1, state: r.ride.state, over: false });
    });
    expect(builtIn).toEqual([]);
  });
});
