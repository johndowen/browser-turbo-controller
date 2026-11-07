import { useState, type FormEvent } from "react";
import { MAX_RIDER_WEIGHT, MIN_RIDER_WEIGHT, type WeightResult } from "@turbo/core";

/** The Rider's weight, used to calculate Virtual Speed. It has a default, so it is always shown. */
export function RiderWeightForm({ weight, onSave }: { weight: number; onSave: (kilograms: number) => Promise<WeightResult> }) {
  const [input, setInput] = useState(String(weight));
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await onSave(Number(input));
    setError(result.ok ? null : result.message);
  };

  return (
    <form onSubmit={submit} aria-label="Rider weight">
      <label>
        Weight{" "}
        <input type="number" min={MIN_RIDER_WEIGHT} max={MAX_RIDER_WEIGHT} step={0.1} required value={input} onChange={(e) => setInput(e.target.value)} style={{ width: 90 }} /> kg
      </label>{" "}
      <button type="submit">Save weight</button>
      <span style={{ color: "#666" }}> Used for Virtual Speed.</span>
      {error ? (
        <span role="alert" style={{ color: "#c0392b" }}>
          {" "}
          {error}
        </span>
      ) : null}
    </form>
  );
}
