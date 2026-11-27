import { applyAll, changesIn } from "./apply.mjs";
import { createClient, redact } from "./client.mjs";
import { portDir } from "./dir.mjs";

export async function findDrift(client, dir) {
  return changesIn(await applyAll(client, dir, { dryRun: true }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const drift = await findDrift(createClient(process.env), portDir());
    if (drift.length) {
      console.error(`Port differs from ${portDir()}/: ${drift.join(", ")}`);
      process.exit(1);
    }
    console.log(`Port matches ${portDir()}/`);
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
