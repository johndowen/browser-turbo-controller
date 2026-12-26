import { Button } from "./components.js";
import { type StorageWarningEnv, storageWarning } from "./storageWarning.js";

export function storageNoticeChecker(watch: {
  readWaiting: () => Promise<readonly string[]>;
  storage: NonNullable<StorageWarningEnv["storage"]>;
  memory: StorageWarningEnv["memory"];
  show: (text: string | null) => void;
}): { check: () => Promise<void>; stop: () => void } {
  let latest = 0;
  let stopped = false;
  const check = async (): Promise<void> => {
    latest += 1;
    const mine = latest;
    const current = () => !stopped && mine === latest;
    try {
      const waiting = await watch.readWaiting();
      if (!current()) return;
      if (waiting.length === 0) {
        watch.show(null);
        return;
      }
      const text = await storageWarning({
        storage: watch.storage,
        waiting,
        memory: watch.memory,
      });
      if (!current()) return;
      const after = await watch.readWaiting();
      if (!current()) return;
      if (after.length === 0) watch.show(null);
      else if (text !== null) watch.show(text);
    } catch {
      return;
    }
  };
  return {
    check,
    stop: () => {
      stopped = true;
    },
  };
}

export function StorageNotice({
  text,
  onDismiss,
}: {
  text: string;
  onDismiss: () => void;
}) {
  return (
    <section role="status" className="storage-notice">
      <span>{text}</span>
      <Button compact onClick={onDismiss}>
        Dismiss
      </Button>
    </section>
  );
}
