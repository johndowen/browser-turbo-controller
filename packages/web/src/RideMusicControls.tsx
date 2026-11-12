import { Button } from "./components.js";
import { Icon } from "./icons.js";

export interface RideMusicControlsProps {
  readonly volume: number;
  readonly muted: boolean;
  readonly disabled: boolean;
  readonly onVolume: (volume: number) => void;
  readonly onMuted: (muted: boolean) => void;
  readonly onNextSong: () => void;
}

/** Volume, mute and Next song: shown only while the Ride has music. */
export function RideMusicControls(props: RideMusicControlsProps) {
  const { volume, muted, disabled } = props;
  return (
    <fieldset className="ride-music" aria-label="Music">
      <label className="ride-music-volume">
        <span className="ride-pill-label">Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(e) => props.onVolume(Number(e.target.value) / 100)}
        />
      </label>
      <Button aria-pressed={muted} onClick={() => props.onMuted(!muted)}>
        {muted ? "Unmute" : "Mute"}
      </Button>
      <Button disabled={disabled} onClick={props.onNextSong}>
        <Icon name="skip" />
        Next song
      </Button>
    </fieldset>
  );
}
