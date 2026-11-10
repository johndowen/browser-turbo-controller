import { type BluetoothLog, bluetoothLog } from "@turbo/core";

/** Development and test builds only; a production build drops everything behind this. */
export const TRAIL_ENABLED: boolean =
  import.meta.env.DEV || import.meta.env.MODE === "test";

const pageContext = () => ({
  origin: location.origin,
  browser: navigator.userAgent,
  secureContext: window.isSecureContext,
});

/** The Bluetooth log, or null in a production build, which records nothing. */
export const btLog: BluetoothLog | null = TRAIL_ENABLED
  ? bluetoothLog({
      now: () => Date.now(),
      storage: {
        getItem: (key) => localStorage.getItem(key),
        setItem: (key, value) => localStorage.setItem(key, value),
      },
      context: pageContext,
      echo: (entry) =>
        console.log("[bt]", entry.source, entry.event, entry.detail ?? ""),
    })
  : null;

interface AdapterWatch {
  getAvailability?(): Promise<boolean>;
  addEventListener?(type: string, listener: (event: Event) => void): void;
  removeEventListener?(type: string, listener: (event: Event) => void): void;
}

/** Logs whether the browser has Web Bluetooth and an adapter, and each change of adapter availability. */
export function logAdapter(log: BluetoothLog): () => void {
  const bt = (navigator as { bluetooth?: AdapterWatch }).bluetooth;
  log.record("adapter", "webBluetooth", { supported: bt !== undefined });
  if (!bt) return () => {};
  void bt
    .getAvailability?.()
    .then((available) => log.record("adapter", "availability", { available }))
    .catch((error: unknown) =>
      log.record("adapter", "availability", {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  const changed = (event: Event) =>
    log.record("adapter", "availability", {
      available: (event as Event & { value?: boolean }).value,
    });
  bt.addEventListener?.("availabilitychange", changed);
  return () => bt.removeEventListener?.("availabilitychange", changed);
}

/** The export as a text file download with a timestamped name. */
export function downloadLog(log: BluetoothLog): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const url = URL.createObjectURL(
    new Blob([log.exportText()], { type: "text/plain" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `bluetooth-log-${stamp}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}
