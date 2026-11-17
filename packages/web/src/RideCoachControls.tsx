import { COACH_STYLES, type CoachStyle } from "@turbo/core";
import { Button, FilterBar } from "./components.js";

export interface RideCoachControlsProps {
  readonly on: boolean;
  readonly volume: number;
  readonly coachStyle: CoachStyle;
  readonly blocked: boolean;
  readonly line?: string | null;
  readonly onToggle: (on: boolean) => void;
  readonly onVolume: (volume: number) => void;
  readonly onStyle: (style: CoachStyle) => void;
}

export function RideCoachControls(props: RideCoachControlsProps) {
  const { on, volume, blocked, line } = props;
  return (
    <section className="ride-music ride-coach" aria-label="Coach">
      <Button aria-pressed={on} onClick={() => props.onToggle(!on)}>
        {on ? "Coach on" : "Coach off"}
      </Button>
      <label className="ride-music-volume">
        <span className="ride-pill-label">Coach volume</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(e) => props.onVolume(Number(e.target.value) / 100)}
        />
      </label>
      <FilterBar
        label="Coach style"
        options={COACH_STYLES}
        value={props.coachStyle}
        onChange={props.onStyle}
      />
      {line ? (
        <p className="ride-coach-line" role="status" aria-live="polite">
          {line}
        </p>
      ) : null}
      {on && blocked ? (
        <p className="ride-coach-blocked" role="status">
          This browser will not let the Coach speak.
        </p>
      ) : null}
    </section>
  );
}
