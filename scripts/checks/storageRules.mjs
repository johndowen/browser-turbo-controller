const KEY_CONSTANT =
  /\bconst\s+([A-Z_]*KEY|DB_NAME|WORKOUTS|PROFILE|PLANS|RIDE_LINES|BY_RIDE)\s*=\s*"([^"]+)"/g;
const DIRECT_CALL =
  /\b(?:local|session)Storage\.(?:getItem|setItem|removeItem)\(\s*"([^"]+)"/g;
const STATE_STORE = /\bstateStore<[^>]*>\(\s*"([^"]+)"/g;
const DEFAULT_NAME = /\boptions\.name\s*\?\?\s*"([^"]+)"/g;
const SKIPPED = new Set(["DOCK_KEY_STEP"]);

export function storageKeysWritten(source) {
  const keys = new Set();
  for (const m of source.matchAll(KEY_CONSTANT)) {
    if (!SKIPPED.has(m[1])) keys.add(m[2]);
  }
  for (const re of [DIRECT_CALL, STATE_STORE, DEFAULT_NAME]) {
    for (const m of source.matchAll(re)) keys.add(m[1]);
  }
  return keys;
}

export function storageDocProblems(doc, sources) {
  const documented = new Set(
    [...doc.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]),
  );
  const problems = [];
  for (const [file, source] of sources) {
    for (const key of storageKeysWritten(source)) {
      if (!documented.has(key)) {
        problems.push(
          `${file}: writes storage key or store "${key}" that docs/storage.md does not list`,
        );
      }
    }
  }
  return problems;
}
