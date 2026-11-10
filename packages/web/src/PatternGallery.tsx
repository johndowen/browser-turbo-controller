import {
  mainZone,
  PATTERNS,
  type PatternId,
  STARTER_WORKOUTS,
  ZONES,
} from "@turbo/core";
import { useState } from "react";
import { Button, Card } from "./components.js";

type Choice = "start" | "starter" | "pattern";

/** The start-point choice for a new Workout: copy a Starter Workout, generate from a Pattern, or Blank. */
export function PatternGallery({
  onChoose,
  onChooseStarter,
  onBlank,
  onCancel,
  initialChoice = "start",
}: {
  onChoose: (id: PatternId) => void;
  onChooseStarter: (id: string) => void;
  onBlank: () => void;
  onCancel: () => void;
  initialChoice?: Choice;
}) {
  const [choice, setChoice] = useState<Choice>(initialChoice);
  return (
    <Card as="section" className="wk-gallery" aria-label="New Workout">
      <h2 className="wk-heading">Start a new Workout</h2>
      {choice === "start" ? (
        <ul className="wk-gallery__list">
          <li>
            <Button onClick={() => setChoice("starter")}>
              Copy a Starter Workout
            </Button>
          </li>
          <li>
            <Button onClick={() => setChoice("pattern")}>Use a Pattern</Button>
          </li>
          <li>
            <Button onClick={onBlank}>Blank</Button>
          </li>
        </ul>
      ) : null}
      {choice === "starter"
        ? ZONES.map((zone) => (
            <div key={zone.id}>
              <h3 className="wk-muted">{zone.name}</h3>
              <ul className="wk-gallery__list">
                {STARTER_WORKOUTS.filter(
                  (w) => mainZone(w.text)?.id === zone.id,
                ).map((w) => (
                  <li key={w.id}>
                    <Button onClick={() => onChooseStarter(w.id)}>
                      {w.name}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        : null}
      {choice === "pattern" ? (
        <ul className="wk-gallery__list">
          {PATTERNS.map((p) => (
            <li key={p.id}>
              <Button onClick={() => onChoose(p.id)}>{p.name}</Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        onClick={choice === "start" ? onCancel : () => setChoice("start")}
      >
        {choice === "start" ? "Cancel" : "Back"}
      </Button>
    </Card>
  );
}
