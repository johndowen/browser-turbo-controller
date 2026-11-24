import {
  addCue,
  type BlockPath,
  type CoachLineKind,
  changeCue,
  coachPool,
  formatWorkoutModel,
  removeCue,
  setStepTalk,
  setWorkoutTalk,
  stepAt,
  TALK_LEVELS,
  type TalkLevel,
  type WorkoutModel,
  type WrittenCue,
  type WrittenSay,
  type WrittenWhen,
} from "@turbo/core";
import { readCoach } from "./coachSettings.js";
import { browserVoice } from "./coachSpeaker.js";
import { Button } from "./components.js";

const WHENS: readonly { kind: WrittenWhen["kind"]; label: string }[] = [
  { kind: "start", label: "At the start" },
  { kind: "halfway", label: "Halfway" },
  { kind: "after", label: "After a time" },
  { kind: "before", label: "Before the end" },
  { kind: "every", label: "Every so often" },
];

const STOCK: readonly { line: CoachLineKind; label: string }[] = [
  { line: "lastMinute", label: "Last minute" },
  { line: "lastThirty", label: "Last 30 seconds" },
  { line: "lastTen", label: "Last 10 seconds" },
  { line: "lastFive", label: "Last 5 seconds" },
  { line: "onTarget", label: "On target" },
  { line: "powerBelow", label: "Power below target" },
  { line: "lockedIn", label: "Locked in" },
  { line: "together", label: "Together" },
];

const OWN = "own";

const isTalk = (value: string): TalkLevel | null =>
  TALK_LEVELS.find((t) => t === value) ?? null;

function cueSpeech(say: WrittenSay): string {
  if (say.kind === "words") return say.text;
  return coachPool(say.line, readCoach().style, true)[0] ?? "";
}

function whenWith(kind: WrittenWhen["kind"], seconds: number): WrittenWhen {
  return kind === "after" || kind === "before" || kind === "every"
    ? { kind, seconds }
    : { kind };
}

function CueRow({
  cue,
  number,
  onChange,
  onRemove,
}: {
  cue: WrittenCue;
  number: number;
  onChange: (cue: WrittenCue) => void;
  onRemove: () => void;
}) {
  const { when, say } = cue;
  const seconds = "seconds" in when ? when.seconds : 0;
  const hear = () => {
    const text = cueSpeech(say);
    const voice = browserVoice();
    if (!voice || text === "") return;
    voice.cancel();
    voice.speak(text, readCoach().volume, () => undefined);
  };
  return (
    <li className="vb-cue" aria-label={`Coach cue ${number}`}>
      <div className="vb-panel__row">
        <select
          aria-label={`Cue ${number} when`}
          value={when.kind}
          onChange={(e) => {
            const kind = WHENS.find((w) => w.kind === e.target.value)?.kind;
            if (kind) onChange({ ...cue, when: whenWith(kind, seconds || 30) });
          }}
        >
          {WHENS.map((w) => (
            <option key={w.kind} value={w.kind}>
              {w.label}
            </option>
          ))}
        </select>
        {"seconds" in when ? (
          <span className="vb-field">
            <input
              type="number"
              min={1}
              className="vb-num"
              aria-label={`Cue ${number} seconds`}
              value={when.seconds}
              onChange={(e) => {
                const n = Math.floor(Number(e.target.value));
                if (n >= 1) onChange({ ...cue, when: whenWith(when.kind, n) });
              }}
            />
            <span>s</span>
          </span>
        ) : null}
      </div>
      <div className="vb-panel__row">
        <select
          aria-label={`Cue ${number} says`}
          value={say.kind === "words" ? OWN : say.line}
          onChange={(e) => {
            const line = STOCK.find((s) => s.line === e.target.value)?.line;
            onChange({
              ...cue,
              say: line
                ? { kind: "stock", line }
                : { kind: "words", text: "Go!" },
            });
          }}
        >
          <option value={OWN}>My own words</option>
          {STOCK.map((s) => (
            <option key={s.line} value={s.line}>
              {s.label}
            </option>
          ))}
        </select>
        {say.kind === "words" ? (
          <input
            type="text"
            className="vb-cue__words"
            aria-label={`Cue ${number} words`}
            defaultValue={say.text}
            key={say.text}
            onChange={(e) => {
              const text = e.target.value.replace(/"/g, "'").trim();
              if (text !== "")
                onChange({ ...cue, say: { kind: "words", text } });
            }}
          />
        ) : null}
      </div>
      <div className="vb-panel__row">
        <Button compact aria-label={`Hear cue ${number}`} onClick={hear}>
          Hear it
        </Button>
        <Button compact aria-label={`Remove cue ${number}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
    </li>
  );
}

function TalkSelect({
  label,
  value,
  inherit,
  onChange,
}: {
  label: string;
  value: TalkLevel | null;
  inherit: string;
  onChange: (talk: TalkLevel | null) => void;
}) {
  return (
    <label className="vb-field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(isTalk(e.target.value))}
      >
        <option value="">{inherit}</option>
        {TALK_LEVELS.map((t) => (
          <option key={t} value={t}>
            {t[0]?.toUpperCase()}
            {t.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CoachCues({
  model,
  at,
  onTextChange,
}: {
  model: WorkoutModel;
  at: BlockPath;
  onTextChange: (text: string) => void;
}) {
  const step = stepAt(model, at);
  if (!step) return null;
  const apply = (next: WorkoutModel) => onTextChange(formatWorkoutModel(next));
  const cues = step.coach?.cues ?? [];
  const keys = cues.map((_, slot) => `slot${slot}`);
  return (
    <details className="vb-coach" open={cues.length > 0 || undefined}>
      <summary>Coach</summary>
      {cues.length > 0 ? (
        <ul className="vb-cues">
          {cues.map((cue, i) => (
            <CueRow
              key={keys[i]}
              cue={cue}
              number={i + 1}
              onChange={(next) => apply(changeCue(model, at, i, next))}
              onRemove={() => apply(removeCue(model, at, i))}
            />
          ))}
        </ul>
      ) : (
        <p>
          <small className="wk-muted">
            The Coach has nothing written for this Step.
          </small>
        </p>
      )}
      <div className="vb-panel__row">
        <Button onClick={() => apply(addCue(model, at))}>Add a cue</Button>
      </div>
      <div className="vb-panel__row">
        <TalkSelect
          label="Talkativeness for this Step"
          value={step.coach?.talk ?? null}
          inherit="Same as the workout"
          onChange={(talk) => apply(setStepTalk(model, at, talk))}
        />
      </div>
      <div className="vb-panel__row">
        <TalkSelect
          label="Talkativeness for the whole workout"
          value={model.talk ?? null}
          inherit="Rider's choice"
          onChange={(talk) => apply(setWorkoutTalk(model, talk))}
        />
      </div>
    </details>
  );
}
