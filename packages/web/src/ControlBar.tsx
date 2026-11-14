// biome-ignore-all lint/a11y/useSemanticElements: ARIA group roles chosen deliberately for the control bar; matches RideScreen
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./components.js";
import { type Dock, dockFromPointer } from "./controlBarDock.js";
import { Icon } from "./icons.js";

const DRAG_THRESHOLD_PX = 12;

export interface ControlBarProps {
  dock: Dock;
  refocus?: boolean;
  onDock: (dock: Dock) => void;
  paused: boolean;
  over: boolean;
  discardDisabled?: boolean;
  intensity: number;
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

export function ControlBar(p: ControlBarProps) {
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const handle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (p.refocus) handle.current?.focus();
  }, [p.refocus]);
  const other: Dock = p.dock === "top" ? "bottom" : "top";
  return (
    <div
      className={`control-bar control-bar--${p.dock}`}
      role="group"
      aria-label="Ride controls"
    >
      <div className="control-bar__row">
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
          <span>Move controls</span>
        </Button>
        <Button
          variant="primary"
          className="control-bar__primary"
          disabled={p.over}
          onClick={p.onToggle}
        >
          <Icon name={p.paused ? "play" : "pause"} />
          {p.paused ? "Resume" : "Pause"}
        </Button>
        <div
          className="control-bar__intensity"
          role="group"
          aria-label="Intensity"
        >
          <Button disabled={p.over || p.lowerDisabled} onClick={p.onLower}>
            −1%
          </Button>
          <output aria-label="Intensity as percent of Target">
            <span className="ride-pill-label">Intensity</span>
            <b>{p.intensity}%</b>
          </output>
          <Button disabled={p.over || p.raiseDisabled} onClick={p.onRaise}>
            +1%
          </Button>
        </div>
        <Button disabled={p.over} onClick={p.onSkip}>
          <Icon name="skip" />
          Skip step
        </Button>
        <Button disabled={p.over} onClick={p.onLap}>
          <Icon name="lap" />
          Lap
        </Button>
        <Button disabled={p.over} onClick={p.onFinish}>
          <Icon name="finish" />
          Finish
        </Button>
        <Button
          variant="danger"
          disabled={p.discardDisabled}
          onClick={p.onDiscard}
        >
          <Icon name="trash" />
          Discard…
        </Button>
      </div>
      {p.extra ? <div className="control-bar__pair">{p.extra}</div> : null}
    </div>
  );
}
