import { factoryRel } from "../packageRoot.mjs";

const FOLDER = factoryRel();
const LITERAL = new RegExp(
  `["'\`\\s(](?:\\./)?${FOLDER}/(?:\\.sandcastle|scripts)/`,
);
const TEST_FILE = /\.test\.(?:mjs|ts)$/;
const SOURCE_FILE = /\.(?:mjs|ts|sh)$/;
const COMMENT_LINE = /^\s*(?:\/\/|\*|#)/;

export function factoryPathProblems(files) {
  const problems = [];
  for (const [path, text] of files) {
    if (!path.startsWith(`${FOLDER}/`) || TEST_FILE.test(path)) continue;
    if (!SOURCE_FILE.test(path)) continue;
    text.split("\n").forEach((line, i) => {
      if (LITERAL.test(line) && !COMMENT_LINE.test(line)) {
        problems.push(
          `${path}:${i + 1}: a literal path through the factory folder. Find the factory's own files with factoryFile or factoryRel from the package-root helper.`,
        );
      }
    });
  }
  return problems;
}
