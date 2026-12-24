export type GuardResult<T> =
  | { readonly kind: "ran"; readonly value: T }
  | { readonly kind: "busy" };

let held = false;

export async function oneImportAtATime<T>(
  work: () => Promise<T>,
): Promise<GuardResult<T>> {
  if (held) return { kind: "busy" };
  held = true;
  try {
    return { kind: "ran", value: await work() };
  } finally {
    held = false;
  }
}
