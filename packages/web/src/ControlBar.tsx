import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./components.js";
import { type Dock, dockFromPointer } from "./controlBarDock.js";
import { Icon } from "./icons.js";

const DRAG_THRESHOLD_PX = 12;
const FREE_RIDE_LOWER_STEPS = [-50, -10];
const FREE_RIDE_RAISE_STEPS = [10, 50];

export interface ControlBarProps {
  dock: Dock;
  refocus?: boolean;
  onDock: (dock: Dock) => void;
  paused: boolean;
  waiting?: boolean;
  over: boolean;
  discardDisabled?: boolean;
  intensity: number;
  freeRideWatts?: number | null;
  onFreeRide?: (deltaWatts: number) => void;
  targetBpm?: number | null;
  lowerDisabled: boolean;
  raiseDisabled: boolean;
  onToggle: () => void;
  onLower: () => void;
  onRaise: () => void;
  onSkip: () => void;
  onLap: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  extra?: ReactNode;
}

function primaryLabel(p: Pick<ControlBarProps, "paused" | "waiting">) {
  if (p.waiting) return "Start";
  if (p.paused) return "Resume";
  return "Pause";
}

export function ControlBar(p: ControlBarProps) {
  const bpm = typeof p.targetBpm === "number";
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const handle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (p.refocus) handle.current?.focus();
  }, [p.refocus]);
  const other: Dock = p.dock === "top" ? "bottom" : "top";
  return (
    <section
      className={`control-bar control-bar--${p.dock}`}
      aria-label="Ride controls"
    >
      <div
        className={`control-bar__row${bpm || typeof p.freeRideWatts === "number" ? " control-bar__row--wide" : ""}`}
      >
        <Button
          compact
          ref={handle}
          className="control-bar__handle"
          aria-label="Move controls"
          title={`Move controls to the ${other}`}
          onPointerDown={(e) => {
            start.current = e.clientY;
            dragged.current = false;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerUp={(e) => {
            if (
              start.current !== null &&
              Math.abs(e.clientY - start.current) > DRAG_THRESHOLD_PX
            ) {
              dragged.current = true;
              p.onDock(dockFromPointer(e.clientY, window.innerHeight));
            }
            start.current = null;
          }}
          onClick={() => {
            if (dragged.current) dragged.current = false;
            else p.onDock(other);
          }}
        >
          <Icon name="grip" />
          <span className="control-bar__label">Move controls</span>
        </Button>
        <Button
          variant="primary"
          className="control-bar__primary"
          disabled={p.over}
          onClick={p.onToggle}
        >
          <Icon name={p.paused ? "play" : "pause"} />
          <span className="control-bar__label">{primaryLabel(p)}</span>
        </Button>
        {typeof p.freeRideWatts === "number" ? (
          <section className="control-bar__free-ride" aria-label="Target power">
            {FREE_RIDE_LOWER_STEPS.map((d) => (
              <Button
                key={d}
                disabled={p.over}
                onClick={() => p.onFreeRide?.(d)}
              >
                {`−${-d} W`}
              </Button>
            ))}
            <output aria-label="Target power in watts">
              <span className="ride-pill-label">Target power</span>
              <b>{`${p.freeRideWatts} W`}</b>
            </output>
            {FREE_RIDE_RAISE_STEPS.map((d) => (
              <Button
                key={d}
                disabled={p.over}
                onClick={() => p.onFreeRide?.(d)}
              >
                {`+${d} W`}
              </Button>
            ))}
          </section>
        ) : (
          // biome-ignore lint/a11y/useSemanticElements: rideLayout.test pins the section element
          <section
            className="control-bar__intensity"
            role="group"
            aria-label={bpm ? "Target heart rate" : "Intensity"}
          >
            <Button disabled={p.over || p.lowerDisabled} onClick={p.onLower}>
              {bpm ? "−1 bpm" : "−1%"}
            </Button>
            <output
              aria-label={
                bpm
                  ? "Target heart rate in bpm"
                  : "Intensity as percent of Target"
              }
            >
              <span className="ride-pill-label">
                {bpm ? "Target heart rate" : "Intensity"}
              </span>
              <b>{bpm ? `${p.targetBpm} bpm` : `${p.intensity}%`}</b>
            </output>
            <Button disabled={p.over || p.raiseDisabled} onClick={p.onRaise}>
              {bpm ? "+1 bpm" : "+1%"}
            </Button>
          </section>
        )}
        <Button disabled={p.over} onClick={p.onSkip}>
          <Icon name="skip" />
          <span className="control-bar__label">Skip step</span>
        </Button>
        <Button disabled={p.over} onClick={p.onLap}>
          <Icon name="lap" />
          <span className="control-bar__label">Lap</span>
        </Button>
        <Button
          className="control-bar__finish"
          disabled={p.over}
          onClick={p.onFinish}
        >
          <Icon name="finish" />
          <span className="control-bar__label">Finish</span>
        </Button>
        <hr className="control-bar__divider" />
        <Button
          variant="danger"
          className="control-bar__discard"
          disabled={p.discardDisabled}
          onClick={p.onDiscard}
        >
          <Icon name="trash" />
          <span className="control-bar__label control-bar__label--icon">
            Discard…
          </span>
        </Button>
      </div>
      {p.extra ? <div className="control-bar__pair">{p.extra}</div> : null}
    </section>
  );
}
