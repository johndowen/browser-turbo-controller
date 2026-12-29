import {
  type Analysis,
  type Library,
  type LoadSource,
  MAX_ENTERED_LOAD,
} from "@turbo/core";
import { useState } from "react";
import { useRiderSettings } from "./accountSettings.js";
import { Button } from "./components.js";
import type { RideCommands } from "./waitingRides.js";

const loadSourceText = (source: LoadSource) =>
  source === "none" ? "no Load" : `from ${source}`;

export function OutdoorRidePanel({
  id,
  analysis,
  commands,
  library,
  onChanged,
}: {
  id: string;
  analysis: Analysis;
  commands: RideCommands;
  library: Library;
  onChanged: () => void;
}) {
  const rider = useRiderSettings(library);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = analysis.outdoorLoad;
  if (!load) return null;

  const save = async () => {
    const value = text.trim() === "" ? NaN : Number(text);
    const result = await commands.enterLoad(id, value, {
      ftp: rider.ftp,
      thresholdHeartRate: rider.thresholdHeartRate,
    });
    if (result.ok) {
      setError(null);
      onChanged();
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="outdoor-panel">
      <p>
        <b>{load.indoor ? "Synced indoor ride." : "Outdoor Ride."}</b> Load{" "}
        {Math.round(load.load)} ({loadSourceText(load.source)}
        {load.source === "entered" ? ", entered by you" : ""}).
      </p>
      {load.source === "none" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            This Ride has no Load. Enter one:{" "}
            <input
              type="number"
              inputMode="decimal"
              min={1}
              max={MAX_ENTERED_LOAD}
              step="any"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>{" "}
          <Button type="submit">Save Load</Button>
        </form>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
