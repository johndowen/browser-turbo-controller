import { factoryRel } from "../packageRoot.mjs";

const TEXT_MATCHERS = [
  /\.test\(/,
  /\.match(?:All)?\(/,
  /\.search\(/,
  /\.replace(?:All)?\(/,
  /new RegExp\b/,
  /\.includes\(/,
  /\.startsWith\(/,
  /\bexec\(/,
];

const TEXT_SOURCES =
  /\b(tail|reason|message|stderr|stdout|output|text|title|body)\b/;

export function outcomeTextProblems(path, src) {
  const problems = [];
  if (
    path !== factoryRel(".sandcastle/supervisor.ts") &&
    path !== factoryRel(".sandcastle/usageLimit.ts") &&
    path !== ".sandcastle/main.ts"
  )
    return problems;
  src.split("\n").forEach((line, index) => {
    if (/\/\/|^\s*\*/.test(line)) return;
    const phrase = /(usage limit|rate limit|limit reached|hit your limit)/i;
    const regexOnPhrase =
      /\/[^/\n]*(limit|rate_limit)[^/\n]*\/[a-z]*\s*\.test/i;
    if (regexOnPhrase.test(line)) {
      problems.push(
        `${path}:${index + 1}: the factory's state is a typed outcome; never match a phrase such as a usage limit in error, agent or ticket text.`,
      );
    } else if (
      path !== ".sandcastle/main.ts" &&
      TEXT_MATCHERS.some((m) => m.test(line)) &&
      TEXT_SOURCES.test(line) &&
      !phrase.test(line) &&
      !/restartReason|slice\(/.test(line)
    ) {
      problems.push(
        `${path}:${index + 1}: the supervisor decides from the typed outcome, never by searching loop, agent or ticket text.`,
      );
    }
  });
  return problems;
}
