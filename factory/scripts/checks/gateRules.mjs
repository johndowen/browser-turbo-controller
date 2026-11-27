import { factoryRel } from "../packageRoot.mjs";

const TEXT_MATCHERS = [
  /\.test\(/,
  /\.match(?:All)?\(/,
  /\.search\(/,
  /\.replace\(/,
  /new RegExp\b/,
  /\.includes\(/,
  /\.startsWith\(/,
];

export function gateTextProblems(path, src) {
  const problems = [];
  if (path !== factoryRel(".sandcastle/gates.ts")) return problems;
  src.split("\n").forEach((line, index) => {
    if (TEXT_MATCHERS.some((m) => m.test(line))) {
      problems.push(
        `${path}:${index + 1}: a gate must decide from verifiable facts (an exit code, a file that ran, a diff), never by matching phrases in agent, ticket or comment text.`,
      );
    }
  });
  const input = src.match(/type GateInput = \{[^}]*\}/)?.[0] ?? "";
  if (/:\s*string;/.test(input.replace(/issueId: string;/g, ""))) {
    problems.push(
      `${path}: GateInput may carry no free text (only the issue id and run facts).`,
    );
  }
  return problems;
}
