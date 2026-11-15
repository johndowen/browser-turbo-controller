export type WakeLockSentinelLike = { release(): Promise<void> };
export type WakeLockHost = {
  wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> };
};
export type VisibilityHost = {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
};

export function keepAwake(
  nav: WakeLockHost,
  doc: VisibilityHost,
): { stop(): void } {
  let sentinel: WakeLockSentinelLike | null = null;
  let stopped = false;
  let requesting = false;

  const acquire = async () => {
    if (stopped || requesting || sentinel || !nav.wakeLock) return;
    if (doc.visibilityState !== "visible") return;
    requesting = true;
    try {
      const got = await nav.wakeLock.request("screen");
      if (stopped) await got.release();
      else sentinel = got;
    } catch {
      sentinel = null;
    } finally {
      requesting = false;
    }
  };
  const onVisibility = () => {
    if (doc.visibilityState === "visible") void acquire();
    else sentinel = null;
  };

  doc.addEventListener("visibilitychange", onVisibility);
  void acquire();
  return {
    stop() {
      stopped = true;
      doc.removeEventListener("visibilitychange", onVisibility);
      const held = sentinel;
      sentinel = null;
      if (held) void held.release().catch(() => {});
    },
  };
}
