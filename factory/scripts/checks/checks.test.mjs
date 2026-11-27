import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { commentProblems, stripComments } from "./comments.mjs";
import { guardrailProblems } from "./guardrails.mjs";
import { assertNeutralFile } from "./neutralTest.mjs";
import { referenceProblems } from "./references.mjs";
import { unsafeFindings, unsafeProblems } from "./unsafe.mjs";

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

describe("unsafe typing", () => {
  const messages = (src) =>
    unsafeProblems(unsafeFindings("a.ts", src), "").join("\n");
  it("fails any in each position and names the alternative", () => {
    for (const src of [
      "const a: any = 1;",
      "const a = b as any;",
      "const a: Array<any> = [];",
      "function f(x: string | any) {}",
    ]) {
      assert.match(messages(src), /unsafe typing \(any\).*unknown/, src);
    }
  });
  it("passes unknown and words containing any", () => {
    assert.equal(messages("const a: unknown = 1; const company = many;"), "");
  });
  it("fails a non-null assertion and names the alternative", () => {
    for (const src of ["a!.b;", "f(a!);", "x[0]!;", "const y = a.b!;"]) {
      assert.match(messages(src), /unsafe typing \(non-null\).*narrow/, src);
    }
  });
  it("passes negation and inequality", () => {
    assert.equal(messages("if (!a && b != c && d !== e) {}"), "");
  });
  it("fails an unchecked cast and names the alternative", () => {
    for (const src of [
      "const a = b as Foo;",
      "const a = b as unknown as Foo;",
      "const a = b as { x: number };",
      "const a = b as string[];",
    ]) {
      assert.match(messages(src), /unsafe typing \(cast\).*type guard/, src);
    }
  });
  it("passes as const, as unknown, renamed imports and strings", () => {
    const src = [
      'import { a as b } from "./a.js";',
      'export { c as d } from "./c.js";',
      "const e = [1] as const;",
      "const f = g as unknown;",
      'const h = "cast as Foo, a!.b, x: any";',
    ].join("\n");
    assert.equal(messages(src), "");
  });
  it("reports the real line and text when comments precede a cast", () => {
    const src = "// one\n// two\n/* three\nfour */\nconst a = b as Foo;";
    const found = unsafeFindings("a.ts", src);
    assert.equal(found.length, 1);
    assert.match(found[0].message, /^a\.ts:5 .*"const a = b as Foo;"/);
    assert.equal(found[0].key, "a.ts | cast | const a = b as Foo;");
    assert.deepEqual(unsafeProblems(found, found[0].key), []);
  });
  it("ignores comments", () => {
    assert.equal(messages("// x as Foo\nconst a = 1;"), "");
  });
  it("accepts a baselined finding and rejects a second copy of it", () => {
    const found = unsafeFindings("a.ts", "const a = b as Foo;");
    assert.deepEqual(unsafeProblems(found, found[0].key), []);
    assert.equal(unsafeProblems([...found, ...found], found[0].key).length, 1);
  });
  it("fails a baseline entry that the code no longer has", () => {
    const problems = unsafeProblems([], "a.ts | cast | const a = b as Foo;");
    assert.equal(problems.length, 1);
    assert.match(problems[0], /remove it from the baseline/);
  });
});

describe("documentation references", () => {
  const known = {
    exists: (path) => path === "a/real.ts",
    scripts: ["check"],
  };
  it("passes references that exist", () => {
    const text = "See `a/real.ts`, run `pnpm check`.";
    assert.deepEqual(referenceProblems("README.md", text, known), []);
  });
  it("no longer treats ADR numbers or paths as references", () => {
    const text = "ADR 0042 and notes/adr/0099-y.md";
    assert.deepEqual(referenceProblems("notes/guide.md", text, known), []);
  });
  it("names each missing reference and its file and line", () => {
    const text = "ok\n`a/missing.ts` and `pnpm nope`";
    const found = referenceProblems("notes/guide.md", text, known);
    assert.equal(found.length, 2);
    assert.match(found[0], /notes\/guide\.md:2: path "a\/missing\.ts"/);
    assert.match(found.join("\n"), /script "pnpm nope"/);
  });
});

describe("guardrail ledger", () => {
  const checks = ["lint", "secret-scan"];
  const ok = [
    { name: "a", kind: "mechanical", check: "lint", incident: "#1" },
    { name: "b", kind: "prose", reason: "needs judgement", incident: "#2" },
    { name: "c", kind: "mechanical", check: "secret-scan", incident: "#3" },
  ];
  const run = (ledger) => guardrailProblems(JSON.stringify(ledger), checks);
  it("passes a clean ledger", () => assert.deepEqual(run(ok), []));
  it("fails a mechanical entry naming a missing check", () => {
    const found = run([...ok, { ...ok[0], name: "d", check: "nope" }]);
    assert.equal(found.length, 1);
    assert.match(found[0], /"nope", which does not exist/);
  });
  it("fails an existing check missing from the ledger", () => {
    const found = run(ok.slice(0, 2));
    assert.equal(found.length, 1);
    assert.match(found[0], /"secret-scan" is missing/);
  });
  it("fails a prose entry with no reason", () => {
    const found = run([...ok, { name: "e", kind: "prose", incident: "#4" }]);
    assert.match(found.join("\n"), /gives no reason/);
  });
  it("fails an entry with no incident or ticket", () => {
    const found = run([{ ...ok[0], incident: "" }, ...ok.slice(1)]);
    assert.match(found.join("\n"), /no incident or ticket/);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
