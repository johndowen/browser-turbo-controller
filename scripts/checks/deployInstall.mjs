const WORKFLOWS = [
  ".github/workflows/ci.yml",
  ".github/workflows/cloudflare-test.yml",
];

export function workflowJobs(text) {
  const start = text.search(/^jobs:\s*$/m);
  if (start < 0) return [];
  const lines = text.slice(start).split("\n").slice(1);
  const jobs = [];
  for (const line of lines) {
    const id = /^ {2}([\w-]+):\s*$/.exec(line);
    if (id) jobs.push({ id: id[1], name: id[1], body: "" });
    else if (jobs.length) {
      const last = jobs[jobs.length - 1];
      last.body += `${line}\n`;
      const name = /^ {4}name:\s*(.+?)\s*$/.exec(line);
      if (name) last.name = name[1].replace(/^["']|["']$/g, "");
    }
  }
  return jobs;
}

export function deployInstallProblems(files) {
  const problems = [];
  for (const [path, text] of files) {
    for (const job of workflowJobs(text)) {
      if (!/wrangler\S*\s+(?:deploy|secret)/.test(job.body)) continue;
      const where = `${path}: job "${job.name}"`;
      if (/FACTORY_PACKAGES_TOKEN/.test(job.body))
        problems.push(`${where} reads the factory package token.`);
      if (/software-factory/.test(job.body))
        problems.push(`${where} installs @johndowen/software-factory.`);
      for (const m of job.body.matchAll(/pnpm (?:install|i)\b[^\n]*/g))
        if (!/--filter\b/.test(m[0]))
          problems.push(
            `${where} runs "${m[0].trim()}", which installs the whole workspace and so the factory; limit it with --filter.`,
          );
    }
  }
  return problems;
}

export { WORKFLOWS };
