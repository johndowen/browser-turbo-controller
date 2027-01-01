import { intervalsWorkoutText } from "../packages/core/src/intervalsWorkout.ts";
import { parseWorkout, planWorkout } from "../packages/core/src/workout.ts";

export const PROOF_WORKOUT =
  "Warm up\n-10m ramp 50-75%\n\nMain set 5x\n-3m 105%\n-2m 55%\n\nSteady\n-20m Z2 HR\n-5m 50%";

function flatten(steps) {
  const out = [];
  for (const s of steps ?? []) {
    if (Array.isArray(s.steps)) {
      for (let i = 0; i < (s.reps ?? 1); i += 1) out.push(...flatten(s.steps));
    } else out.push(s.duration);
  }
  return out;
}

function hours(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h${String(m).padStart(2, "0")}m`;
}

function addDays(day, days) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function proveIntervals({ env, fetch, log, today }) {
  const id = env.INTERVALS_ATHLETE_ID;
  const key = env.INTERVALS_API_KEY;
  if (!id || !key) {
    log("Set INTERVALS_ATHLETE_ID and INTERVALS_API_KEY first.");
    return 1;
  }
  const day = addDays(today, 14);
  const externalId = `btc-prove-${day}`;
  const base = `https://intervals.icu/api/v1/athlete/${id}`;
  const headers = {
    Authorization: `Basic ${Buffer.from(`API_KEY:${key}`).toString("base64")}`,
    "Content-Type": "application/json",
  };
  const parsed = parseWorkout(PROOF_WORKOUT);
  if (!parsed.workout) {
    log("The proof Workout did not parse.");
    return 1;
  }
  const workout = parsed.workout;
  const text = intervalsWorkoutText(workout);
  const btcSeconds = workout.steps.map((s) => s.durationSeconds);
  const btcTotal = planWorkout(workout, null).durationSeconds;
  let code = 0;
  try {
    const sent = await fetch(`${base}/events/bulk?upsert=true`, {
      method: "POST",
      headers,
      body: JSON.stringify([
        {
          category: "WORKOUT",
          start_date_local: `${day}T00:00:00`,
          type: "Ride",
          name: "btc proof",
          description: text,
          external_id: externalId,
        },
      ]),
    });
    if (!sent.ok) {
      log(`Sending failed: intervals.icu answered HTTP ${sent.status}.`);
      code = 1;
    } else {
      const events = await sent.json();
      const eventId = events?.[0]?.id;
      const read = await fetch(`${base}/events/${eventId}`, {
        method: "GET",
        headers,
      });
      const event = await read.json();
      const doc = event?.workout_doc ?? {};
      const theirs = flatten(doc.steps);
      const line = (who, steps, total) =>
        `${who} ${steps.length} Steps, ${hours(total)}, ${steps.join(" ")}`;
      log(line("btc:          ", btcSeconds, btcTotal));
      log(line("intervals.icu:", theirs, doc.duration ?? 0));
      const same =
        theirs.length === btcSeconds.length &&
        theirs.every((v, i) => v === btcSeconds[i]) &&
        doc.duration === btcTotal;
      if (same) log("Same Steps and total time.");
      else {
        log("Steps or total time differ.");
        code = 1;
      }
    }
  } catch {
    log("The proof could not be completed.");
    code = 1;
  } finally {
    try {
      await fetch(`${base}/events/bulk-delete`, {
        method: "PUT",
        headers,
        body: JSON.stringify([{ external_id: externalId }]),
      });
      const left = await fetch(`${base}/events?oldest=${day}&newest=${day}`, {
        method: "GET",
        headers,
      });
      const list = await left.json();
      if (
        Array.isArray(list) &&
        !list.some((e) => e.external_id === externalId)
      ) {
        log(`Removed: nothing left on ${day}.`);
      } else {
        log(`Check ${day} on intervals.icu: the proof may still be there.`);
        code = 1;
      }
    } catch {
      log(`Check ${day} on intervals.icu: the proof may still be there.`);
      code = 1;
    }
  }
  return code;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await proveIntervals({
    env: process.env,
    fetch: globalThis.fetch,
    log: console.log,
    today: new Date().toISOString().slice(0, 10),
  });
}
