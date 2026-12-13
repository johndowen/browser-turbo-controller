import type { TrainingBaseline } from "@turbo/core";
import { useState } from "react";
import { readGoal, type SavedGoal, setFtpGoal, writeGoal } from "./ftpGoal.js";

export function FtpGoalCard({
  ftp,
  baseline,
  fitness,
  today,
}: {
  ftp: number | null;
  baseline: TrainingBaseline | null;
  fitness: number;
  today: string;
}) {
  const [goal, setGoal] = useState<SavedGoal | null>(readGoal);
  const [target, setTarget] = useState("");
  const [weeks, setWeeks] = useState("8");
  const [message, setMessage] = useState<string | null>(null);
  const save = () => {
    const r = setFtpGoal({
      ftp,
      targetFtp: Number(target),
      weeks: Number(weeks),
      baseline,
      fitness,
      today,
    });
    if (!r.ok) return setMessage(r.message);
    setGoal(r.goal);
    setMessage(null);
  };
  const clear = () => {
    writeGoal(null);
    setGoal(null);
    setMessage(null);
  };
  return (
    <section className="card fitness-goal" aria-label="FTP target">
      <h2>FTP target</h2>
      {ftp === null ? (
        <p>Set your FTP first, then you can set a target.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label>
            Target FTP (W)
            <input
              type="number"
              inputMode="numeric"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
          <label>
            Weeks
            <input
              type="number"
              inputMode="numeric"
              value={weeks}
              onChange={(e) => setWeeks(e.target.value)}
            />
          </label>
          <button type="submit">Set target</button>
          {goal ? (
            <button type="button" onClick={clear}>
              Clear target
            </button>
          ) : null}
        </form>
      )}
      {message ? <p role="alert">{message}</p> : null}
      {goal ? (
        <p>
          FTP target {goal.targetFtp} W in {goal.weeks} weeks. Each week's
          target load shows on the Calendar.
        </p>
      ) : null}
    </section>
  );
}
