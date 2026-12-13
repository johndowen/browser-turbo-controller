export type FtpTestMinutes = 8 | 12 | 20;

export const FTP_TEST_MINUTES: readonly FtpTestMinutes[] = [8, 12, 20];
export const DEFAULT_FTP_TEST_MINUTES: FtpTestMinutes = 8;

export const FTP_TEST_WARMUP_SECONDS = 600;

const FACTOR: Record<FtpTestMinutes, number> = { 8: 0.9, 12: 0.92, 20: 0.95 };

export const isFtpTestMinutes = (n: unknown): n is FtpTestMinutes =>
  n === 8 || n === 12 || n === 20;

export function ftpTestWorkoutText(minutes: FtpTestMinutes): string {
  return `-${FTP_TEST_WARMUP_SECONDS / 60}m 55%\n-${minutes}m 100%\n-5m 50%`;
}

export function proposeFtpFromTest(
  minutes: FtpTestMinutes,
  effortWatts: readonly number[],
): number | null {
  const seconds = minutes * 60;
  if (effortWatts.length < seconds) return null;
  const step = effortWatts.slice(0, seconds);
  const average = step.reduce((t, w) => t + w, 0) / seconds;
  return Math.round(average * FACTOR[minutes]);
}
