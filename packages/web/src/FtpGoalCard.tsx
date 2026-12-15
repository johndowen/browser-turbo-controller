import {
  FTP_TEST_MINUTES,
  type FtpTestMinutes,
  isFtpTestMinutes,
  type TrainingBaseline,
} from "@turbo/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import { onAccountChange } from "./accountIdentity.js";
import {
  readGoal,
  type SavedGoal,
  setFtpGoal,
  setTestMinutes,
  testMinutesOf,
  writeGoal,
} from "./ftpGoal.js";
import { generationNotice } from "./planWorkouts.js";

export function FtpGoalCard({
  ftp,
  baseline,
  fitness,
  today,
  proposal = null,
  onAccept,
  onKeep,
}: {
  proposal?: number | null;
  onAccept?: (ftp: number) => void;
  onKeep?: () => void;
  ftp: number | null;
  baseline: TrainingBaseline | null;
  fitness: number;
  today: string;
}) {
  const [goal, setGoal] = useState<SavedGoal | null>(readGoal);
  useEffect(() => onAccountChange(() => setGoal(readGoal())), []);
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
  const pick = (m: FtpTestMinutes) => setGoal(setTestMinutes(m) ?? goal);
  const clear = () => {
    writeGoal(null);
    setGoal(null);
    setMessage(null);
  };
  const planNotice = useSyncExternalStore(
    generationNotice.subscribe,
    generationNotice.get,
    () => null,
  );
  return (
    <section className="card fitness-goal" aria-label="FTP target">
      <h2>FTP target</h2>
      {planNotice ? <p role="status">{planNotice}</p> : null}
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
        <>
          <p>
            FTP target {goal.targetFtp} W in {goal.weeks} weeks. Each week's
            target load shows on the Calendar.
          </p>
          <p>
            {ftp ?? 0} W of {goal.targetFtp} W
          </p>
          <label>
            FTP test length
            <select
              value={testMinutesOf(goal)}
              onChange={(e) => {
                const m = Number(e.target.value);
                if (isFtpTestMinutes(m)) pick(m);
              }}
            >
              {FTP_TEST_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </label>
        </>
      ) : null}
      {proposal !== null ? (
        <div role="status">
          <p>Your test suggests an FTP of {proposal} W.</p>
          <button type="button" onClick={() => onAccept?.(proposal)}>
            Use {proposal} W
          </button>
          <button type="button" onClick={onKeep}>
            Keep my FTP
          </button>
        </div>
      ) : null}
    </section>
  );
}
