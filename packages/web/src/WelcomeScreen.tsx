import { Button } from "./components.js";
export function WelcomeScreen({
  onSetUp,
  onLookAround,
}: {
  onSetUp: () => void;
  onLookAround: () => void;
}) {
  return (
    <section aria-label="Welcome" className="welcome">
      <h2 className="dialog__title">Welcome</h2>
      <p>Build a Workout, ride it on your Turbo, and see your training.</p>
      <div className="form-actions">
        <Button variant="primary" onClick={onSetUp}>
          Set me up
        </Button>
        <Button onClick={onLookAround}>Look around first</Button>
      </div>
    </section>
  );
}
