import type { RemoteMusic as RemoteMusicStatus } from "@turbo/core";
import { Button } from "./components.js";
import { Icon } from "./icons.js";

export interface RemoteMusicProps {
  readonly music: RemoteMusicStatus | null;
  readonly disabled: boolean;
  readonly onVolume: (volume: number) => void;
  readonly onMuted: (muted: boolean) => void;
  readonly onNextSong: () => void;
}

export function RemoteMusic(props: RemoteMusicProps) {
  const { music, disabled } = props;
  if (!music) return null;
  return (
    <fieldset className="remote-page__music" aria-label="Music">
      <label className="remote-page__volume">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          disabled={disabled}
          value={Math.round(music.volume * 100)}
          onChange={(e) => props.onVolume(Number(e.target.value) / 100)}
        />
      </label>
      <div className="remote-page__row">
        <Button
          block
          aria-pressed={music.muted}
          disabled={disabled}
          onClick={() => props.onMuted(!music.muted)}
        >
          {music.muted ? "Unmute" : "Mute"}
        </Button>
        <Button block disabled={disabled} onClick={props.onNextSong}>
          <Icon name="skip" />
          Next song
        </Button>
      </div>
    </fieldset>
  );
}
