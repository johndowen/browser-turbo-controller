import { configuredSandboxKind } from "./sandbox.ts";

const chosen = configuredSandboxKind();
if ("error" in chosen) {
  console.error(chosen.error);
  process.exit(1);
}
console.log(chosen.kind);
