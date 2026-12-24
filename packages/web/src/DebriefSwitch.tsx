import type { AccountRider } from "./RiderForm.js";

export function rideDebriefSave(
  account: AccountRider | undefined,
): ((on: boolean) => Promise<void>) | undefined {
  const save = account?.onSaveAsync;
  if (!save) return undefined;
  return (on) => save("rideDebrief", on);
}

export function DebriefSwitch({
  on,
  onSave,
}: {
  on: boolean;
  onSave: ((on: boolean) => Promise<void>) | undefined;
}) {
  return (
    <>
      <label className="settings__choice">
        <input
          type="checkbox"
          role="switch"
          aria-checked={on}
          checked={on}
          disabled={!onSave}
          onChange={(e) => {
            void onSave?.(e.target.checked);
          }}
        />{" "}
        After-Ride debrief
      </label>
      <p className="muted">Ride numbers only: no location, name or email.</p>
    </>
  );
}
