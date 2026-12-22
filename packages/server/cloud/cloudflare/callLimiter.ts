const WINDOW_MS = 60000;

export type LimitCheck = { allowed: boolean; log: boolean };

export const callLimiter = () => {
  const allowedAt = new Map<string, number[]>();
  const loggedAt = new Map<string, number>();
  return {
    check(
      rider: string,
      answer: string,
      limit: number,
      now: number,
    ): LimitCheck {
      const key = `${rider}\n${answer}`;
      const recent = (allowedAt.get(key) ?? []).filter(
        (t) => now - t <= WINDOW_MS,
      );
      if (recent.length < limit) {
        recent.push(now);
        allowedAt.set(key, recent);
        return { allowed: true, log: false };
      }
      allowedAt.set(key, recent);
      const last = loggedAt.get(key);
      if (last !== undefined && now - last <= WINDOW_MS)
        return { allowed: false, log: false };
      loggedAt.set(key, now);
      return { allowed: false, log: true };
    },
  };
};
