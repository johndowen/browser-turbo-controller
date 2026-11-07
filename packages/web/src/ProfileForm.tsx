import { useState, type FormEvent } from "react";
import type { FtpResult } from "@turbo/core";
import { useBack } from "./remoteNavigation.js";

/**
 * The Rider's FTP. On first use (no FTP yet) the form is open and explains why
 * it is asked for; afterwards it shows the FTP with an Edit button.
 */
export function ProfileForm({ ftp, onSave }: { ftp: number | null; onSave: (ftp: number) => Promise<FtpResult> }) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState(ftp === null ? "" : String(ftp));
  const [error, setError] = useState<string | null>(null);
  const open = editing || ftp === null;
  useBack(() => {
    if (editing) setEditing(false);
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await onSave(Number(input));
    if (result.ok) {
      setEditing(false);
      setError(null);
    } else {
      setError(result.message);
    }
  };

  if (!open) {
    return (
      <p>
        FTP <b>{ftp} W</b>{" "}
        <button
          type="button"
          onClick={() => {
            setInput(String(ftp));
            setEditing(true);
          }}
        >
          Edit
        </button>
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Rider profile"
      style={ftp === null ? { background: "#eef3fb", border: "1px solid #c9d8ef", borderRadius: 4, padding: "8px 12px" } : {}}
    >
      {ftp === null ? (
        <p style={{ margin: "0 0 6px" }}>
          Enter your FTP to see Workouts in watts. Until then the preview shows percent of FTP only.
        </p>
      ) : null}
      <label>
        FTP{" "}
        <input
          type="number"
          min={1}
          step={1}
          required
          value={input}
          onChange={(e) => setInput(e.target.value)}
          style={{ width: 90 }}
        />{" "}
        W
      </label>{" "}
      <button type="submit">Save FTP</button>
      {ftp !== null ? (
        <>
          {" "}
          <button type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </>
      ) : null}
      {error ? (
        <p role="alert" style={{ color: "#c0392b", margin: "4px 0 0" }}>
          {error}
        </p>
      ) : null}
    </form>
  );
}
