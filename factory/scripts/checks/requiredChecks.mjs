const jobsOf = (yml) => {
  const jobs = [];
  let inJobs = false;
  let job = null;
  for (const line of yml.split("\n")) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (!inJobs) continue;
    if (/^\S/.test(line)) break;
    const id = line.match(/^ {2}([\w-]+):\s*$/);
    if (id) {
      job = { id: id[1], name: null, uses: null };
      jobs.push(job);
      continue;
    }
    const name = line.match(/^ {4}name:\s*(.+?)\s*$/);
    if (name && job) job.name = name[1].replace(/^(["'])(.*)\1$/, "$2");
    const uses = line.match(
      /^ {4}uses:\s*(?:\.\/|[\w.-]+\/[\w.-]+\/)\.github\/workflows\/([^\s@]+)(?:@\S+)?\s*$/,
    );
    if (uses && job) job.uses = uses[1];
  }
  return jobs;
};

export const calledWorkflows = (yml) =>
  jobsOf(yml)
    .map((job) => job.uses)
    .filter(Boolean);

const dynamic = (name) => name.includes("${{");

export function producedChecks(workflows) {
  const out = new Set();
  for (const yml of Object.values(workflows)) {
    if (/^on:\n {2}workflow_call:/m.test(yml)) continue;
    for (const job of jobsOf(yml)) {
      const own = job.name ?? job.id;
      if (!job.uses) {
        if (!dynamic(own)) out.add(own);
        continue;
      }
      for (const called of jobsOf(workflows[job.uses] ?? "")) {
        const inner = called.name ?? called.id;
        if (!dynamic(inner) && !dynamic(own)) out.add(`${own} / ${inner}`);
      }
    }
  }
  return [...out];
}

export function withCalledWorkflows(workflows, readCalled) {
  const out = { ...workflows };
  for (const yml of Object.values(workflows))
    for (const name of calledWorkflows(yml)) {
      if (name in out) continue;
      const text = readCalled(name);
      if (text != null) out[name] = text;
    }
  return out;
}

export function missingCheckProblems(required, workflows) {
  const produced = producedChecks(workflows);
  const tail = (n) => n.split(" / ").pop();
  return required
    .filter((name) => !produced.includes(name))
    .map((old) => {
      const renamed = produced.filter((p) => tail(p) === tail(old));
      const hint =
        renamed.length === 1
          ? `renamed to "${renamed[0]}"`
          : "no workflow produces it any more";
      return `required check "${old}" ${hint}. Change the workflow back, or ask the owner to change the branch ruleset and requiredChecks together.`;
    });
}

export function rulesetProblems(required, contexts) {
  return [
    ...required
      .filter((r) => !contexts.includes(r))
      .map((r) => `ruleset does not require "${r}" (listed in requiredChecks)`),
    ...contexts
      .filter((c) => !required.includes(c))
      .map(
        (c) => `ruleset requires "${c}", which requiredChecks does not list`,
      ),
  ];
}

export function requiredChecksOf(settingsText) {
  const list = JSON.parse(settingsText).requiredChecks;
  return Array.isArray(list) ? list : null;
}
