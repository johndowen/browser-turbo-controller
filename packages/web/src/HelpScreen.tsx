import { useBack } from "./confirm.js";
import { HELP_ENTRIES, type HelpTarget } from "./helpEntries.js";
import { Icon } from "./icons.js";

/** Help: how-do-I answers, each linking to the screen that does the thing. */
export function HelpScreen({
  onBack,
  onOpen,
}: {
  onBack: () => void;
  onOpen: (target: HelpTarget) => void;
}) {
  useBack(onBack);
  return (
    <section aria-label="Help" className="settings">
      <div className="screen-header">
        <button type="button" onClick={onBack}>
          <Icon name="back" /> Back
        </button>
        <h2>Help</h2>
      </div>
      <div className="settings__column">
        {HELP_ENTRIES.map((entry) => (
          <div key={entry.question} className="card help__entry">
            <h3>{entry.question}</h3>
            <p>{entry.answer}</p>
            <button type="button" onClick={() => onOpen(entry.target)}>
              {entry.action}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
