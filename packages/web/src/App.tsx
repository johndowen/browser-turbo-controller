import { WorkoutEditor } from "./WorkoutEditor.js";

export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 1200, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>Browser Turbo Controller</h1>
      <WorkoutEditor />
    </main>
  );
}
