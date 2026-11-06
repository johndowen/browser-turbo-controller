# Coding Standards

## Language

- Use the terms in `GLOSSARY.md` exactly (Turbo, Rider, Workout, Step, Ramp, Zone, Load, FTP, Ride, Ride File, Lap, Paused, Resume...). Do not introduce synonyms from its "Avoid" lists in code, UI copy or tests.
- TypeScript throughout, strict mode. No `any`; no unchecked casts.

## Structure

- `packages/core` is DOM-free and headless: no `document`, `window`, Web Bluetooth or storage APIs. All Ride, Workout and calculation logic lives there. Its tsconfig must keep excluding the DOM lib.
- `packages/web` imports core as `@turbo/core` through the path alias (docs/adr/0004). Do not add a pnpm workspace dependency between packages: Docker-made symlinks cannot be deleted on the Windows host.
- Hardware sits behind the device port. Real Bluetooth code is an adapter at the edge; everything else runs against the simulated Turbo.
- The Ride File is an append-only event log; Ride state is a fold over it (docs/adr/0001, 0003). Never mutate or rewrite stored lines.
- One shared calculation module computes planned and ridden numbers.

## Testing

- Test external behaviour through the core seam (parse, calculate, ride events in, state out) and the device port with the simulated Turbo and an injected clock. Do not test internal functions.
- Each acceptance criterion in a ticket maps to at least one test.
- Tests are deterministic: no real time, no network, no real Bluetooth.
- Crash behaviour is tested by discarding all in-memory state and rebuilding from the stored Ride File.
- Real FTMS adapter code is tested with recorded byte fixtures.

## Files

- Source files use LF line endings (enforced by `.gitattributes`). Do not commit line-ending-only changes.
