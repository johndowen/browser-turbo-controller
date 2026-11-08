import { PATTERNS, type PatternId } from "@turbo/core";

/** The gallery shown when creating a Workout: a Pattern to generate Steps from, or a blank Workout. */
export function PatternGallery({
  onChoose,
  onBlank,
  onCancel,
}: {
  onChoose: (id: PatternId) => void;
  onBlank: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="wk-gallery card" aria-label="New Workout">
      <h2 className="wk-heading">Start a new Workout</h2>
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
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}
