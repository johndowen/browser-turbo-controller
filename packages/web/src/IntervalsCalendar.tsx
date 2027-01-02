import { useState } from "react";
import type { AccountRider } from "./RiderForm.js";

export type SendResult = { text: string; failed: boolean };

export const intervalsCalendarOn = (
  values: Partial<Record<string, unknown>> | undefined,
): boolean => values?.intervalsCalendar === true;

export function intervalsCalendarSave(
  account: AccountRider | undefined,
): ((on: boolean) => Promise<void>) | undefined {
  const save = account?.onSaveAsync;
  if (!save) return undefined;
  return (on) => save("intervalsCalendar", on);
}

export async function sendPlannedDays(
  fetcher: typeof fetch,
  token: string | null,
  tz: number,
): Promise<SendResult> {
  if (!token) return { text: "Not sent. Sign in required.", failed: true };
  let response: Response;
  try {
    response = await fetcher(`/api/intervals-calendar?tz=${tz}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    return { text: "Not sent. btc could not be reached.", failed: true };
  }
  const raw: unknown = await response.json().catch(() => null);
  const body: { sent?: unknown; error?: unknown } =
    typeof raw === "object" && raw !== null ? raw : {};
  if (response.ok && typeof body.sent === "number") {
    const n = body.sent;
    if (n === 0)
      return { text: "No planned days from today onwards.", failed: false };
    return {
      text: `Sent ${n} planned ${n === 1 ? "day" : "days"}.`,
      failed: false,
    };
  }
  if (typeof body.error === "string" && body.error)
    return { text: `Not sent. ${body.error}`, failed: true };
  return {
    text: `Not sent. btc answered HTTP ${response.status}.`,
    failed: true,
  };
}

export async function turnIntervalsCalendar(
  on: boolean,
  save: (on: boolean) => Promise<void>,
  send: () => Promise<SendResult>,
): Promise<{ on: boolean; result: SendResult | null }> {
  try {
    await save(on);
  } catch (e) {
    return {
      on: false,
      result: {
        text:
          e instanceof Error && e.message
            ? e.message
            : "Could not keep the setting.",
        failed: true,
      },
    };
  }
  if (!on) return { on: false, result: null };
  return { on: true, result: await send() };
}

export function IntervalsCalendarSwitch({
  connected,
  on,
  onSave,
  send,
}: {
  connected: boolean;
  on: boolean;
  onSave: (on: boolean) => Promise<void>;
  send: () => Promise<SendResult>;
}) {
  const [shown, setShown] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const checked = shown ?? on;
  const change = async (next: boolean) => {
    setShown(next);
    setBusy(true);
    setResult(null);
    const turned = await turnIntervalsCalendar(next, onSave, send);
    setShown(null);
    setResult(turned.result);
    setBusy(false);
  };
  return (
    <>
      <label className="settings__switch">
        <input
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          disabled={!connected || busy}
          onChange={(e) => void change(e.target.checked)}
        />{" "}
        Send planned Workouts to intervals.icu
      </label>
      <p className="muted">Use the same FTP in btc, intervals.icu and Zwift.</p>
      {connected ? null : (
        <p className="muted">
          Save your intervals.icu details above to turn this on.
        </p>
      )}
      {result ? (
        <p role={result.failed ? "alert" : "status"}>{result.text}</p>
      ) : null}
    </>
  );
}
