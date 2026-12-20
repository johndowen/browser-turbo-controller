const LOOP = /\bwhile\s*\(|\bsetInterval\s*\(/;
const SERVER = /\bfetch\s*\(|\/api\/|\bhandshake\.(?:get|put)\s*\(/;
const WINDOW = 12;

export function pollingFindings(path, source) {
  const lines = source.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    if (!LOOP.test(line)) return;
    const body = lines.slice(i, i + WINDOW).join("\n");
    if (SERVER.test(body)) found.push({ path, line: i + 1 });
  });
  return found;
}

const HAS = {
  backoff: /backoff|\*\*/i,
  "give-up limit": /give[-_ ]?up/i,
  "hidden-tab pause": /visibilityState|visibility\b|\bhidden\b/i,
};

export function pollingProblems(files) {
  const problems = [];
  for (const [path, source] of files) {
    for (const f of pollingFindings(path, source)) {
      const missing = Object.keys(HAS).filter((k) => !HAS[k].test(source));
      if (missing.length)
        problems.push(
          `${path}:${f.line} polls the server without ${missing.join(", ")}`,
        );
    }
  }
  return problems;
}
