import type { FtpResult, IntervalsCredentials } from "@turbo/core";
import { type FormEvent, useState } from "react";
import { Button } from "./components.js";

/** intervals.icu athlete ID and API key, kept in this browser's profile only. */
export function IntervalsForm({
  credentials,
  onSave,
}: {
  credentials: IntervalsCredentials | null;
  onSave: (athleteId: string, apiKey: string) => Promise<FtpResult>;
}) {
  const [athleteId, setAthleteId] = useState(credentials?.athleteId ?? "");
  const [apiKey, setApiKey] = useState(credentials?.apiKey ?? "");
  const [message, setMessage] = useState<{
    text: string;
    failed: boolean;
  } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await onSave(athleteId, apiKey);
    setMessage(
      result.ok
        ? { text: "Saved.", failed: false }
        : { text: result.message, failed: true },
    );
  };

  return (
    <form onSubmit={submit} aria-label="intervals.icu" className="form-stack">
      <div className="field">
        <label className="field__label">
          intervals.icu athlete ID
          <span className="field__control">
            <input
              value={athleteId}
              onChange={(e) => setAthleteId(e.target.value)}
              placeholder="i12345"
              className="input--wide"
            />
          </span>
        </label>
      </div>
      <div className="field">
        <label className="field__label">
          API key
          <span className="field__control">
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="input--wide"
            />
          </span>
        </label>
        <p className="note">
          Stored only in this browser. Never included in any export or Ride
          File.
        </p>
      </div>
      <div className="form-actions">
        <Button type="submit">Save intervals.icu</Button>
        {message ? (
          <span
            role={message.failed ? "alert" : "status"}
            className={message.failed ? "msg--error" : "msg--ok"}
          >
            {message.text}
          </span>
        ) : null}
      </div>
    </form>
  );
}
