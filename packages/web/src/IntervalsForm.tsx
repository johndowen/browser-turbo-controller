import type { FtpResult, IntervalsCredentials } from "@turbo/core";
import { type FormEvent, useState } from "react";
import { Button } from "./components.js";

export async function saveIntervalsDetails(
  saveOnDevice: () => Promise<FtpResult>,
  saveToAccount: (() => Promise<string | null>) | null,
): Promise<{ text: string; failed: boolean; retry: boolean }> {
  const result = await saveOnDevice();
  if (!result.ok) return { text: result.message, failed: true, retry: false };
  const problem = saveToAccount ? await saveToAccount() : null;
  if (problem !== null)
    return {
      text: `Not saved to your account. ${problem}`,
      failed: true,
      retry: true,
    };
  return { text: "Saved.", failed: false, retry: false };
}

export function IntervalsForm({
  credentials,
  onSave,
  toAccount = null,
}: {
  toAccount?: (() => Promise<string | null>) | null;
  credentials: IntervalsCredentials | null;
  onSave: (athleteId: string, apiKey: string) => Promise<FtpResult>;
}) {
  const [athleteId, setAthleteId] = useState(credentials?.athleteId ?? "");
  const [apiKey, setApiKey] = useState(credentials?.apiKey ?? "");
  const [message, setMessage] = useState<{
    text: string;
    failed: boolean;
    retry: boolean;
  } | null>(null);

  const run = async () => {
    setMessage(
      await saveIntervalsDetails(
        () => onSave(athleteId, apiKey),
        toAccount ?? null,
      ),
    );
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await run();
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
          Signed in, it follows you to your other devices. Never included in any
          export or Ride File.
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
        {message?.retry ? (
          <Button type="button" onClick={() => void run()}>
            Try again
          </Button>
        ) : null}
      </div>
    </form>
  );
}
