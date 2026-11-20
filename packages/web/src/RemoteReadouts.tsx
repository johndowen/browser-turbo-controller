import {
  type HoldLimit,
  type HoldState,
  type RemoteReadings,
  ZONES,
} from "@turbo/core";
import { useLayoutEffect, useRef } from "react";
import { PLACEHOLDER, ReadoutTile } from "./RideReadouts.js";

export const STALE_AFTER_MS = 3000;

const show = (value: number | null) =>
  value === null ? PLACEHOLDER : String(Math.round(value));

export interface RemoteHold {
  readonly targetHeartRate: number;
  readonly state: HoldState;
  readonly limit: HoldLimit | null;
}

function holdWords(hold: RemoteHold): string {
  switch (hold.state) {
    case "settling":
      return "Settling: power waits while heart rate catches up.";
    case "holding":
      return "Holding your heart rate.";
    case "limit":
      return `Heart rate is ${hold.limit === "lowest" ? "above" : "below"} target at the ${hold.limit} power.`;
    case "lost":
      return "Heart rate is lost, so power is held where it is.";
    case "none":
      return "This Step rides its starting power.";
  }
}

export function remoteReadoutColour(
  readings: RemoteReadings | null,
): string | null {
  if (!readings) return null;
  return ZONES.find((zone) => zone.id === readings.zone)?.colour ?? null;
}

export function RemoteReadouts({
  readings,
  hold = null,
}: {
  readings: RemoteReadings | null;
  hold?: RemoteHold | null;
}) {
  const big = useRef<HTMLOutputElement>(null);
  const colour = remoteReadoutColour(readings);
  useLayoutEffect(() => {
    if (colour) big.current?.style.setProperty("--zone-colour", colour);
    else big.current?.style.removeProperty("--zone-colour");
  }, [colour]);
  const watts = readings?.power ?? null;
  const target = readings?.target ?? null;
  const bpm = readings?.heartRate ?? null;
  const value = hold ? bpm : watts;
  const unit = hold ? "bpm" : "W";
  const powerTargetText = target === null ? "Target –" : `Target ${target} W`;
  const targetText = hold
    ? `Target ${hold.targetHeartRate} bpm`
    : powerTargetText;
  return (
    <section className="remote-readouts" aria-label="Readings">
      <div className="remote-readouts__power">
        <output
          ref={big}
          aria-label={hold ? "Heart rate" : "Power"}
          aria-live="off"
          className="remote-readouts__watts"
        >
          {show(value)}
        </output>
        <span className="remote-readouts__unit">
          {value === null ? "" : unit}
        </span>
        <span className="remote-readouts__target">{targetText}</span>
      </div>
      {hold ? (
        <p className="remote-readouts__hold" role="status">
          {holdWords(hold)}
        </p>
      ) : null}
      <div className="remote-readouts__tiles">
        {hold ? (
          <ReadoutTile label="Power" value={show(watts)} unit="W" />
        ) : (
          <ReadoutTile label="Heart rate" value={show(bpm)} unit="bpm" />
        )}
        <ReadoutTile
          label="Cadence"
          value={show(readings?.cadence ?? null)}
          unit="rpm"
        />
      </div>
    </section>
  );
}
