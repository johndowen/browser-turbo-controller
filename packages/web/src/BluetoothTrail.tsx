import type { BluetoothLog, BluetoothLogEntry } from "@turbo/core";
import { useEffect, useReducer, useRef } from "react";
import { downloadLog } from "./btLog.js";
import { StatusPill } from "./components.js";
import { Icon } from "./icons.js";

/** How many of the newest lines the trail shows. */
export const TRAIL_LINES = 200;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
/** Local time to the millisecond. */
export const clockTime = (at: number): string => {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
};

export const trailLine = (e: BluetoothLogEntry): string =>
  [
    clockTime(e.at),
    e.source,
    e.event,
    e.detail === undefined ? "" : JSON.stringify(e.detail),
  ]
    .join(" ")
    .trimEnd();

/** A live, collapsed trail of the Bluetooth log, with Download and Clear. */
export function BluetoothTrail({ log }: { log: BluetoothLog }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => log.subscribe(refresh), [log]);
  const entries = log.entries();
  const shown = entries.slice(-TRAIL_LINES);
  const box = useRef<HTMLPreElement>(null);
  const following = useRef(true);
  // Follow the newest line unless the Rider has scrolled up to read.
  useEffect(() => {
    const el = box.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  });
  return (
    <details className="devices__trail">
      <summary className="devices__trail-summary">
        <Icon name="log" />
        <span className="devices__trail-text">
          <b>Bluetooth log</b>
          <small>Connection details for troubleshooting</small>
        </span>
        <StatusPill className="devices__trail-count">
          {entries.length} events
        </StatusPill>
        <Icon name="down" />
      </summary>
      <pre
        ref={box}
        className="devices__trail-lines"
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 8;
        }}
      >
        {shown.length === 0
          ? "Nothing logged yet."
          : shown.map(trailLine).join("\n")}
      </pre>
      <button type="button" onClick={() => downloadLog(log)}>
        Download Bluetooth log
      </button>
      <button type="button" onClick={() => log.clear()}>
        Clear log
      </button>
    </details>
  );
}
