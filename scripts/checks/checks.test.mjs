import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adrProblems,
  avoidTerms,
  glossaryProblems,
  newProblems,
  spacingProblems,
  spacingTokens,
} from "./checks.mjs";
import { commentProblems, stripComments } from "./comments.mjs";

const glossary = `**Workout**:
A plan.
_Avoid_: Session, plan, program

**Library**:
Stored.
_Avoid_: Catalogue, Workout (the plan)
`;

describe("glossary terms", () => {
  const terms = avoidTerms(glossary);
  it("skips terms the glossary defines itself and bracketed notes", () => {
    assert.deepEqual(terms, ["Session", "plan", "program", "Catalogue"]);
  });
  it("passes copy that uses the glossary's words", () => {
    const src = `const a = <p>Open your Workout Library</p>;`;
    assert.deepEqual(glossaryProblems("a.tsx", src, terms), []);
  });
  it("fails copy that uses an avoided term", () => {
    const src = `const a = <p>Open the Catalogue</p>;`;
    const found = glossaryProblems("a.tsx", src, terms);
    assert.equal(found.length, 1);
    assert.match(found[0].message, /Catalogue/);
  });
  it("ignores imports and comments", () => {
    const src = `import { Catalogue } from "./Catalogue.js";\n// the Catalogue page`;
    assert.deepEqual(glossaryProblems("a.tsx", src, terms), []);
  });
  it("accepts a problem listed in the baseline only", () => {
    const found = glossaryProblems("a.tsx", `x("Open the Catalogue")`, terms);
    assert.deepEqual(newProblems(found, found[0].key), []);
    assert.equal(newProblems(found, "# nothing").length, 1);
  });
});

describe("spacing tokens", () => {
  const sizes = spacingTokens(":root { --space-1: 4px;\n--space-2: 8px; }");
  it("reads the token sizes", () => assert.deepEqual(sizes, [4, 8]));
  it("passes a token and a size no token covers", () => {
    assert.deepEqual(
      spacingProblems(
        "a.css",
        "a {\n  padding: var(--space-2) 5px;\n  border: 8px solid red;\n}",
        sizes,
      ),
      [],
    );
  });
  it("fails a raw px that equals a token", () => {
    const found = spacingProblems("a.css", "a {\n  gap: 8px;\n}", sizes);
    assert.equal(found.length, 1);
    assert.match(found[0], /a\.css:2: gap uses 8px/);
  });
});

describe("ADR numbers", () => {
  it("passes unique numbers", () => {
    assert.deepEqual(adrProblems(["0001-a.md", "0002-b.md"]), []);
  });
  it("fails a duplicated number", () => {
    const found = adrProblems(["0008-a.md", "0008-b.md", "0009-c.md"]);
    assert.equal(found.length, 1);
    assert.match(found[0], /0008/);
  });
});

describe("comments", () => {
  it("flags line, block, doc, css and hash comments", () => {
    assert.equal(commentProblems("a.ts", "const a = 1; // why\n").length, 1);
    assert.equal(
      commentProblems("a.ts", "/** doc */\nexport const a = 1;\n").length,
      1,
    );
    assert.equal(
      commentProblems("a.css", "/* x */\na { color: red; }\n").length,
      1,
    );
    assert.equal(commentProblems("a.sh", "echo hi # why\n").length, 1);
  });
  it("ignores comment markers inside strings, templates, regexes and shell expansions", () => {
    const dollar = "$";
    const src = [
      'const a = "http://x";',
      `const b = \`${dollar}{"//"} /* \`;`,
      "const c = /\\//;",
      "",
    ].join("\n");
    assert.deepEqual(commentProblems("a.ts", src), []);
    const sh = `echo "a #b" ${dollar}{#x} ${dollar}#\n`;
    assert.deepEqual(commentProblems("a.sh", sh), []);
  });
  it("keeps directives that tools read", () => {
    const src =
      '// biome-ignore lint/x: y\n// @ts-expect-error z\n/// <reference types="vite/client" />\n';
    assert.deepEqual(commentProblems("a.ts", src), []);
    assert.deepEqual(commentProblems("a.sh", "#!/usr/bin/env bash\n"), []);
    assert.deepEqual(
      commentProblems("a.css", "/* biome-ignore-all lint/x: y */\n"),
      [],
    );
  });
  it("strips a whole-line comment with its line and a trailing one without", () => {
    assert.equal(
      stripComments("a.ts", "// x\nconst a = 1; // y\n"),
      "const a = 1;\n",
    );
  });
});
