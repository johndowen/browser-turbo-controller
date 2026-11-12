import { expect } from "vitest";

/** Returns the value, failing the test with a message naming what was expected if it is missing. */
export function present<T>(value: T | null | undefined, what: string): T {
  expect(value, `expected ${what} to be present`).not.toBeNull();
  expect(value, `expected ${what} to be present`).not.toBeUndefined();
  return value as T;
}
