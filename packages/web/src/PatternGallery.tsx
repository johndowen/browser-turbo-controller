import {
  PATTERNS,
  type PatternId,
  STARTER_GOALS,
  STARTER_WORKOUTS,
} from "@turbo/core";
import { useState } from "react";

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
    <section className="wk-gallery card" aria-label="New Workout">
      <h2 className="wk-heading">Start a new Workout</h2>
      {choice === "start" ? (
        <ul className="wk-gallery__list">
          <li>
            <button
              type="button"
              className="btn wk-gallery__item"
              onClick={() => setChoice("starter")}
            >
              Copy a Starter Workout
            </button>
          </li>
          <li>
            <button
              type="button"
              className="btn wk-gallery__item"
              onClick={() => setChoice("pattern")}
            >
              Use a Pattern
            </button>
          </li>
          <li>
            <button
              type="button"
              className="btn wk-gallery__item"
              onClick={onBlank}
            >
              Blank
            </button>
          </li>
        </ul>
      ) : null}
      {choice === "starter"
        ? STARTER_GOALS.map((goal) => (
            <div key={goal}>
              <h3 className="wk-muted">{goal}</h3>
              <ul className="wk-gallery__list">
                {STARTER_WORKOUTS.filter((w) => w.goal === goal).map((w) => (
                  <li key={w.id}>
                    <button
                      type="button"
                      className="btn wk-gallery__item"
                      onClick={() => onChooseStarter(w.id)}
                    >
                      {w.name}
                    </button>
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
              <button
                type="button"
                className="btn wk-gallery__item"
                onClick={() => onChoose(p.id)}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        className="btn"
        onClick={choice === "start" ? onCancel : () => setChoice("start")}
      >
        {choice === "start" ? "Cancel" : "Back"}
      </button>
    </section>
  );
}
