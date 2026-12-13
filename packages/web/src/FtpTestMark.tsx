import { readGoal, testWorkouts } from "./ftpGoal.js";

export function FtpTestMark({ date }: { date: string }) {
  const goal = readGoal();
  if (!goal || !testWorkouts(goal).some((t) => t.date === date)) return null;
  return <span className="ftp-test-mark">FTP test</span>;
}
