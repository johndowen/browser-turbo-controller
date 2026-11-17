import { Button } from "./components.js";

export interface RideCoachControlsProps {
  readonly on: boolean;
  readonly volume: number;
  readonly blocked: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly onVolume: (volume: number) => void;
}

export function RideCoachControls(props: RideCoachControlsProps) {
  const { on, volume, blocked } = props;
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
      {on && blocked ? (
        <p className="ride-coach-blocked" role="status">
          This browser will not let the Coach speak.
        </p>
      ) : null}
    </section>
  );
}
