const ticketId = "(?:#)?(\\d+)";

export function runReport(log) {
  const tickets = new Map();
  const get = (id) => {
    if (!tickets.has(id)) tickets.set(id, { id, gates: [], outcome: "built" });
    return tickets.get(id);
  };
  for (const m of log.matchAll(
    new RegExp(`^verdict ${ticketId} (\\S+) (PASS|FAIL): (.*)$`, "gm"),
  )) {
    const ticket = get(m[1]);
    ticket.gates.push({ gate: m[2], pass: m[3] === "PASS", reason: m[4] });
  }
  for (const m of log.matchAll(/^\s*✗ \S*?(\d+) \(.*?\) failed: (.*)$/gm)) {
    const ticket = get(m[1]);
    ticket.failed = m[2];
  }
  for (const ticket of tickets.values()) {
    const failedGate = ticket.gates.findLast((g) => !g.pass);
    const lastGate = ticket.gates.at(-1);
    if (failedGate && lastGate && !lastGate.pass) {
      ticket.outcome = `failed gate ${failedGate.gate}: ${failedGate.reason}`;
    } else if (ticket.failed) {
      ticket.outcome = `failed: ${ticket.failed}`;
    } else if (ticket.gates.length > 0) {
      ticket.outcome = "passed every gate";
    }
  }
  const suite = [...log.matchAll(/^Browser suite: (.*)$/gm)].at(-1)?.[1];
  return {
    tickets: [...tickets.values()],
    browserSuite: suite ?? "not run yet",
  };
}

export function reportLines(report) {
  const lines = report.tickets.map((t) => `  #${t.id}: ${t.outcome}`);
  if (lines.length === 0) lines.push("  (no ticket outcome in the log yet)");
  return [
    "ticket outcomes:",
    ...lines,
    `final browser suite: ${report.browserSuite}`,
  ];
}
