import { useState, type FormEvent } from "react";
import type { FtpResult, IntervalsCredentials } from "@turbo/core";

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
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await onSave(athleteId, apiKey);
    setMessage(result.ok ? { text: "Saved.", failed: false } : { text: result.message, failed: true });
  };

  return (
    <form onSubmit={submit} aria-label="intervals.icu">
      <label>
        intervals.icu athlete ID{" "}
        <input value={athleteId} onChange={(e) => setAthleteId(e.target.value)} placeholder="i12345" style={{ width: 90 }} />
      </label>{" "}
      <label>
        API key <input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} style={{ width: 160 }} />
      </label>{" "}
      <button type="submit">Save intervals.icu</button>
      <span style={{ color: "#666" }}> Stored only in this browser. Never included in any export or Ride File.</span>
      {message ? (
        <span role={message.failed ? "alert" : "status"} style={{ color: message.failed ? "#c0392b" : "#2e7d32" }}>
          {" "}
          {message.text}
        </span>
      ) : null}
    </form>
  );
}
