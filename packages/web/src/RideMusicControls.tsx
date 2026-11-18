import { Button } from "./components.js";
import { Icon } from "./icons.js";

export interface RideMusicControlsProps {
  readonly volume: number;
  readonly muted: boolean;
  readonly disabled: boolean;
  readonly onVolume: (volume: number) => void;
  readonly onMuted: (muted: boolean) => void;
  readonly onNextSong: () => void;
  readonly playback: "playing" | "stopped";
  readonly onPlay: () => void;
  readonly onPause: () => void;
  readonly playOnly?: boolean;
}

export function RideMusicControls(props: RideMusicControlsProps) {
  const { volume, muted, disabled } = props;
  const stopped = props.playback === "stopped";
  const playPause = (
    <Button
      disabled={disabled}
      onClick={stopped ? props.onPlay : props.onPause}
    >
      <Icon name={stopped ? "play" : "pause"} />
      {stopped ? "Play" : "Pause"}
    </Button>
  );
  if (props.playOnly)
    return (
      <fieldset className="ride-music" aria-label="Music">
        {playPause}
      </fieldset>
    );
  return (
    <fieldset className="ride-music" aria-label="Music">
      {playPause}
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
