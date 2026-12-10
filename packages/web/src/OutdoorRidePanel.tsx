import {
  type Analysis,
  deleteConfirmation,
  deleteOutdoorRide,
  enterOutdoorLoad,
  type Library,
  type LoadSource,
  MAX_ENTERED_LOAD,
  type RideFileStore,
} from "@turbo/core";
import { useState } from "react";
import { useRiderSettings } from "./accountSettings.js";
import { Button } from "./components.js";
import { askConfirm } from "./confirm.js";
import { deleteRideThroughRides } from "./ridesSync.js";
import { isSignedIn } from "./signedIn.js";
import { syncNow } from "./syncStatus.js";

const loadSourceText = (source: LoadSource) =>
  source === "none" ? "no Load" : `from ${source}`;

export function OutdoorRidePanel({
  id,
  analysis,
  rideFiles,
  library,
  onChanged,
  onDeleted,
}: {
  id: string;
  analysis: Analysis;
  rideFiles: RideFileStore;
  library: Library;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const rider = useRiderSettings(library);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = analysis.outdoorLoad;
  if (!load) return null;

  const save = async () => {
    const value = text.trim() === "" ? NaN : Number(text);
    const result = await enterOutdoorLoad(rideFiles, id, value, {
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

  const remove = async () => {
    if (
      !(await askConfirm(
        deleteConfirmation(analysis.name, "this date", await isSignedIn()),
      ))
    )
      return;
    const result = await deleteOutdoorRide(rideFiles, id);
    if (result.ok) {
      await deleteRideThroughRides(id, rideFiles);
      syncNow();
      onDeleted();
    } else setError(result.message);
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
      <Button variant="danger" onClick={() => void remove()}>
        Delete this Ride…
      </Button>
    </div>
  );
}
