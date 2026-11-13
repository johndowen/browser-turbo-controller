import { Button, Card } from "./components.js";
import { useBack } from "./confirm.js";
import { HELP_ENTRIES, type HelpTarget } from "./helpEntries.js";
import { Icon } from "./icons.js";
import { PrototypeHelp } from "./PrototypeHelpVariants.js";
import { useProtoVariant } from "./PrototypeVariantSwitcher.js";

export function HelpScreen({
  onBack,
  onOpen,
}: {
  onBack: () => void;
  onOpen: (target: HelpTarget) => void;
}) {
  useBack(onBack);
  const protoVariant = useProtoVariant();
  if (protoVariant !== "current") {
    return (
      <PrototypeHelp
        variant={protoVariant}
        entries={HELP_ENTRIES}
        onBack={onBack}
        onOpen={onOpen}
      />
    );
  }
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
