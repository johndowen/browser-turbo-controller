import type { RemoteCoach as RemoteCoachStatus } from "@turbo/core";
import { Button } from "./components.js";

export interface RemoteCoachProps {
  readonly coach: RemoteCoachStatus | null | undefined;
  readonly disabled: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly onVolume: (volume: number) => void;
}

export function RemoteCoach(props: RemoteCoachProps) {
  const { coach, disabled } = props;
  if (!coach) return null;
  return (
    <fieldset className="remote-page__music" aria-label="Coach">
      <label className="remote-page__volume">
        <span>Coach volume</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          disabled={disabled}
          value={Math.round(coach.volume * 100)}
          onChange={(e) => props.onVolume(Number(e.target.value) / 100)}
        />
      </label>
      <Button
        aria-pressed={coach.on}
        disabled={disabled}
        onClick={() => props.onToggle(!coach.on)}
      >
        {coach.on ? "Coach on" : "Coach off"}
      </Button>
    </fieldset>
  );
}
