// biome-ignore-all lint/a11y/useSemanticElements: ARIA roles chosen deliberately for custom controls; separate accessibility review
// biome-ignore-all lint/correctness/useExhaustiveDependencies: dependencies are intentionally limited; changing them alters behaviour, separate cleanup
import {
  analyseText,
  type LineAnalysis,
  type QuickAdd,
  quickAddText,
  suggestAt,
} from "@turbo/core";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

const QUICK_ADDS: { kind: QuickAdd; label: string }[] = [
  { kind: "step", label: "Step" },
  { kind: "ramp", label: "Ramp" },
  { kind: "repeat", label: "Repeat" },
  { kind: "warmup", label: "Warm-up" },
  { kind: "cooldown", label: "Cool-down" },
];

function Highlighted({ line }: { line: LineAnalysis }): ReactNode {
  const out: ReactNode[] = [];
  let at = 0;
  for (const t of line.tokens) {
    if (t.start > at) out.push(line.text.slice(at, t.start));
    out.push(
      <span key={t.start} className={`tok tok--${t.kind}`}>
        {line.text.slice(t.start, t.end)}
      </span>,
    );
    at = t.end;
  }
  out.push(line.text.slice(at));
  return out;
}

/**
 * Text mode: the notation textarea over a highlighted mirror, with a readout
 * and any error beside each line, suggestion chips for the fragment at the
 * caret, and quick-add buttons. Typing never changes the text; only a chip or
 * quick-add the Rider presses does.
 */
export function TextNotation({
  text,
  onTextChange,
  ftp,
  textarea,
  placeholder,
}: {
  text: string;
  onTextChange: (text: string) => void;
  ftp: number | null;
  textarea: React.RefObject<HTMLTextAreaElement | null>;
  placeholder?: string | undefined;
}) {
  const [caret, setCaret] = useState(0);
  const [pendingCaret, setPendingCaret] = useState<number | null>(null);
  const mirror = useRef<HTMLPreElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => analyseText(text, ftp), [text, ftp]);

  const before = text.slice(0, caret);
  const lineIndex = before.split("\n").length - 1;
  const lineStart = before.lastIndexOf("\n") + 1;
  const suggestions = useMemo(
    () =>
      suggestAt(
        (text.split("\n")[lineIndex] ?? "").replace(/\r$/, ""),
        caret - lineStart,
        ftp,
      ),
    [text, lineIndex, caret, lineStart, ftp],
  );

  useEffect(() => {
    if (pendingCaret === null || !textarea.current) return;
    textarea.current.focus();
    textarea.current.setSelectionRange(pendingCaret, pendingCaret);
    setCaret(pendingCaret);
    setPendingCaret(null);
  }, [pendingCaret, text, textarea]);

  const sync = () => {
    const el = textarea.current;
    if (!el) return;
    if (mirror.current) {
      mirror.current.scrollTop = el.scrollTop;
      mirror.current.scrollLeft = el.scrollLeft;
    }
    if (gutter.current) gutter.current.scrollTop = el.scrollTop;
  };

  const choose = (label: string, replaceFrom: number) => {
    const from = lineStart + replaceFrom;
    onTextChange(text.slice(0, from) + label + text.slice(caret));
    setPendingCaret(from + label.length);
  };

  const quickAdd = (kind: QuickAdd) => {
    const added = quickAddText(text, kind);
    onTextChange(added.text);
    setPendingCaret(added.text.length);
  };

  return (
    <>
      <div className="wk-quick" role="group" aria-label="Add to the Workout">
        {QUICK_ADDS.map((q) => (
          <button
            key={q.kind}
            type="button"
            className="btn"
            onClick={() => quickAdd(q.kind)}
          >
            + {q.label}
          </button>
        ))}
      </div>
      <label htmlFor="workout-text" className="wk-label">
        Workout notation
      </label>
      <div className="wk-text">
        <div className="wk-text__edit">
          <pre ref={mirror} className="wk-text__mirror" aria-hidden="true">
            {lines.map((line) => (
              <div
                key={line.line}
                className={line.error ? "wk-line wk-line--error" : "wk-line"}
              >
                <Highlighted line={line} />
              </div>
            ))}
          </pre>
          <textarea
            id="workout-text"
            ref={textarea}
            value={text}
            placeholder={placeholder}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => {
              onTextChange(e.target.value);
              setCaret(e.target.selectionStart);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onScroll={sync}
            aria-describedby="workout-text-errors"
            className="wk-textarea wk-text__input"
          />
        </div>
        <div ref={gutter} className="wk-text__gutter" aria-hidden="true">
          {lines.map((line) => (
            <div
              key={line.line}
              className={line.error ? "wk-gut wk-gut--error" : "wk-gut"}
              title={line.error ?? undefined}
            >
              {line.error ??
                (line.readout
                  ? `${line.readout.time} · ${line.readout.power}`
                  : "")}
            </div>
          ))}
        </div>
      </div>
      <ul
        id="workout-text-errors"
        className="wk-sr-list"
        aria-label="Errors by line"
      >
        {lines
          .filter((l) => l.error)
          .map((l) => (
            <li key={l.line}>
              Line {l.line}: {l.error}
            </li>
          ))}
      </ul>
      <div className="wk-chips" role="group" aria-label="Suggestions">
        {suggestions.map((s) => (
          <button
            key={s.label}
            type="button"
            className="btn wk-chip"
            onClick={() => choose(s.label, s.replaceFrom)}
          >
            {s.label}
          </button>
        ))}
      </div>
    </>
  );
}
