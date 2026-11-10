import { Button, Card } from "./components.js";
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
        <Button onClick={onBack}>
          <Icon name="back" /> Back
        </Button>
        <h2>Help</h2>
      </div>
      <div className="settings__column">
        {HELP_ENTRIES.map((entry) => (
          <Card key={entry.question} className="help__entry">
            <h3>{entry.question}</h3>
            <p>{entry.answer}</p>
            <Button onClick={() => onOpen(entry.target)}>{entry.action}</Button>
          </Card>
        ))}
      </div>
    </section>
  );
}
