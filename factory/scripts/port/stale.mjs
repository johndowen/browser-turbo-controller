import { readFileSync } from "node:fs";
import { createClient, redact } from "./client.mjs";
import { portDir } from "./dir.mjs";

export function findProblems(entities, limits, now = Date.now()) {
  const problems = [];
  const age = (value) => (now - Date.parse(value)) / 1000;
  for (const entity of entities) {
    const p = entity.properties ?? {};
    const who = `${entity.identifier} (factory ${p.factory_id ?? "unknown"})`;
    if (p.status === "requested" && !p.last_heartbeat) {
      if (age(entity.createdAt) > limits.registrationGraceSeconds) {
        problems.push(`${who} was requested and never registered`);
      }
      continue;
    }
    if (p.finished_at || ["Resolved", "Failed", "stopped"].includes(p.status))
      continue;
    if (
      p.last_heartbeat &&
      age(p.last_heartbeat) >
        limits.heartbeatIntervalSeconds * limits.heartbeatIntervals
    ) {
      problems.push(
        `${who} heartbeat is older than ${limits.heartbeatIntervals} intervals`,
      );
    }
    if (
      p.last_progress_time &&
      age(p.last_progress_time) > limits.progressLimitSeconds
    ) {
      problems.push(
        `${who} last progress is older than its limit of ${limits.progressLimitSeconds} seconds`,
      );
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const client = createClient(process.env);
    const limits = JSON.parse(readFileSync(`${portDir()}/checks.json`, "utf8"));
    const data = await client.call(
      "GET",
      "/blueprints/ticketResolution/entities",
    );
    const problems = findProblems(data?.entities ?? [], limits);
    for (const line of problems) console.log(line);
    if (problems.length) process.exit(1);
    console.log("Every factory is alive and making progress.");
  } catch (error) {
    console.error(redact(error.message, process.env));
    process.exit(1);
  }
}
