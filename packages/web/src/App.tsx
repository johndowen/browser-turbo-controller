import { ZONES } from "@turbo/core";

export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "3rem auto", padding: "0 1rem" }}>
      <h1>Browser Turbo Controller</h1>
      <p>Write a Workout, ride it on your Turbo, and review the Ride. Coming soon.</p>
      <ul style={{ display: "flex", gap: 4, listStyle: "none", padding: 0 }} aria-label="Zones">
        {ZONES.map((zone) => (
          <li key={zone.id} title={zone.name} style={{ background: zone.colour, color: "#fff", padding: "2px 8px", borderRadius: 4 }}>
            {zone.id}
          </li>
        ))}
      </ul>
    </main>
  );
}
