import type { DeletedRides } from "@turbo/core";

const KEY = "turbo.deletedRides";

const read = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
};

export const deletedRides: DeletedRides = {
  has: (id) => read().includes(id),
  all: read,
  add(id) {
    const ids = read();
    if (ids.includes(id)) return;
    try {
      localStorage.setItem(KEY, JSON.stringify([...ids, id]));
    } catch {
      return;
    }
  },
};
