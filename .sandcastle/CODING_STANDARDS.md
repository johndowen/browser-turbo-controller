# Coding Standards

## Language

- Use the terms in `GLOSSARY.md` exactly (Turbo, Rider, Workout, Step, Ramp, Zone, Load, FTP, Ride, Ride File, Lap, Paused, Resume...). Do not introduce synonyms from its "Avoid" lists in code, UI copy or tests.
- TypeScript throughout, strict mode. No `any`, non-null assertions (`!`) or unchecked casts; `pnpm check` fails on new ones (`as const` and `as unknown` are allowed). Narrow with a guard or fix the source type. Existing cases sit in `factory/scripts/checks/unsafe-baseline.txt`, which may only shrink.

## Structure

- `packages/core` is DOM-free and headless: no `document`, `window`, Web Bluetooth or storage APIs. All Ride, Workout and calculation logic lives there. Its tsconfig must keep excluding the DOM lib. `pnpm check` enforces this.
- `packages/web` depends on `@turbo/core` as a normal pnpm workspace package. It imports only `@turbo/core` or its declared exports, never internals; `pnpm check` enforces this.
- Hardware sits behind the device port. Real Bluetooth code is an adapter at the edge; everything else runs against the simulated Turbo. Web Bluetooth is touched only in `webBluetooth.ts`; `pnpm check` enforces this.
- The Ride File is an append-only event log; Ride state is a fold over it. Never mutate or rewrite stored lines.
- One shared calculation module computes planned and ridden numbers.

## Testing

- Test external behaviour through the core seam (parse, calculate, ride events in, state out) and the device port with the simulated Turbo and an injected clock. Do not test internal functions.
- Each acceptance criterion in a ticket maps to at least one test.
- Tests are deterministic: no real time, no network, no real Bluetooth.
- Crash behaviour is tested by discarding all in-memory state and rebuilding from the stored Ride File.
- Real FTMS adapter code is tested with recorded byte fixtures.

## Files

- Source files use LF line endings (enforced by `.gitattributes`). Do not commit line-ending-only changes.

## Comments

- Do not write comments. `pnpm check` fails on any comment in source, CSS, shell, YAML or Dockerfile.
- Say it with a name, a type, a test or a lint rule. A decision and its reason belong in a check, the guardrails ledger or the ticket; a term belongs in `GLOSSARY.md`.
- Tool directives are allowed: `biome-ignore`, `@ts-expect-error`, `v8 ignore`, triple-slash references, shebangs.
