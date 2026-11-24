import { applyAll, changesIn } from "./apply.mjs";
import { createClient, redact } from "./client.mjs";

export async function findDrift(client, dir) {
  return changesIn(await applyAll(client, dir, { dryRun: true }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const drift = await findDrift(createClient(process.env), "port");
    if (drift.length) {
      console.error(`Port differs from port/: ${drift.join(", ")}`);
      process.exit(1);
    }
    console.log("Port matches port/");
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
