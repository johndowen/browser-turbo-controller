import type { HintScreen, Library } from "@turbo/core";
import { type ReactNode, useReducer } from "react";
import { Button, PageHeader } from "./components.js";

/** One line per screen, shown the first time it is visited. */
export const HINTS: Record<HintScreen, string> = {
  home: "Home shows what to ride next and how your week is going.",
  workouts: "Pick a ready-made Workout, or build your own with New Workout.",
  calendar: "Plan Workouts on future days; a Ride replaces that day's plan.",
  fitness: "Fitness, Fatigue and Form show how your training is building.",
  settings: "Your numbers, appearance, connections and data live here.",
};

/**
 * A screen's heading with its "?" button, and under it the one-line first-use
 * hint until the Rider dismisses it. "?" brings a dismissed hint back.
 */
export function ScreenHeader({
  library,
  screen,
  title,
  className,
  leading,
  hintHidden = false,
  onHelp,
}: {
  library: Library;
  screen: HintScreen;
  title: string;
  className?: string;
  leading?: ReactNode;
  /** Keep the hint out of sight (Home, under onboarding). */
  hintHidden?: boolean;
  /** Replaces what "?" does (Home reopens the Welcome popup). */
  onHelp?: () => void;
}) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const shown = library.isHintShown(screen) && !hintHidden;
  const change = (action: () => Promise<void>) => () =>
    void action().then(refresh);
  return (
    <>
      <PageHeader
        title={title}
        className={className}
        leading={leading}
        trailing={
          <Button
            className="screen-header__help"
            aria-label={`Help for ${title}`}
            aria-expanded={onHelp ? undefined : shown}
            onClick={onHelp ?? change(() => library.showHint(screen))}
          >
            ?
          </Button>
        }
      />
      {shown ? (
        <p className="screen-hint" role="note">
          <span>{HINTS[screen]}</span>
          <Button
            className="screen-hint__dismiss"
            aria-label={`Dismiss the hint for ${title}`}
            onClick={change(() => library.dismissHint(screen))}
          >
            Got it
          </Button>
        </p>
      ) : null}
    </>
  );
}
