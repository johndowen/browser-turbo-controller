import { type RemoteReadings, ZONES } from "@turbo/core";
import { useLayoutEffect, useRef } from "react";
import { PLACEHOLDER, ReadoutTile } from "./RideReadouts.js";

export const STALE_AFTER_MS = 3000;

const show = (value: number | null) =>
  value === null ? PLACEHOLDER : String(Math.round(value));

export function RemoteReadouts({
  readings,
}: {
  readings: RemoteReadings | null;
}) {
  const power = useRef<HTMLOutputElement>(null);
  const colour = readings
    ? (ZONES.find((zone) => zone.id === readings.zone)?.colour ?? null)
    : null;
  useLayoutEffect(() => {
    if (colour) power.current?.style.setProperty("--zone-colour", colour);
    else power.current?.style.removeProperty("--zone-colour");
  }, [colour]);
  const watts = readings?.power ?? null;
  const target = readings?.target ?? null;
  return (
    <section className="remote-readouts" aria-label="Readings">
      <div className="remote-readouts__power">
        <output
          ref={power}
          aria-label="Power"
          aria-live="off"
          className="remote-readouts__watts"
        >
          {show(watts)}
        </output>
        <span className="remote-readouts__unit">
          {watts === null ? "" : "W"}
        </span>
        <span className="remote-readouts__target">
          {target === null ? "Target –" : `Target ${target} W`}
        </span>
      </div>
      <div className="remote-readouts__tiles">
        <ReadoutTile
          label="Heart rate"
          value={show(readings?.heartRate ?? null)}
          unit="bpm"
        />
        <ReadoutTile
          label="Cadence"
          value={show(readings?.cadence ?? null)}
          unit="rpm"
        />
      </div>
    </section>
  );
}
