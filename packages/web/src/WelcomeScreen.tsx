/** The first-run Welcome: what the app does, then set up or look around. */
export function WelcomeScreen({
  onSetUp,
  onLookAround,
}: {
  onSetUp: () => void;
  onLookAround: () => void;
}) {
  return (
    <section aria-label="Welcome" className="welcome card">
      <h2>Welcome</h2>
      <p>Build a Workout, ride it on your Turbo, and see your training.</p>
      <div className="form-actions">
        <button type="button" className="btn-primary" onClick={onSetUp}>
          Set me up
        </button>
        <button type="button" onClick={onLookAround}>
          Look around first
        </button>
      </div>
    </section>
  );
}
