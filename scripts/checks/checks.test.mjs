import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coreEntryPoints,
  coreHeadlessProblems,
  coreImportProblems,
  devicePortProblems,
} from "./boundaries.mjs";
import {
  adrProblems,
  avoidTerms,
  glossaryProblems,
  newProblems,
  spacingProblems,
  spacingTokens,
} from "./checks.mjs";
import { commentProblems, stripComments } from "./comments.mjs";
import { guardrailProblems } from "./guardrails.mjs";
import { referenceProblems } from "./references.mjs";
import { unsafeFindings, unsafeProblems } from "./unsafe.mjs";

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

describe("core stays headless", () => {
  it("fails on DOM, Bluetooth and storage use, naming the alternative", () => {
    for (const src of [
      "const w = window.innerWidth;",
      "document.title = 'x';",
      "navigator.bluetooth.requestDevice({});",
      "localStorage.setItem('a','b');",
      "indexedDB.open('x');",
    ]) {
      const found = coreHeadlessProblems("packages/core/src/a.ts", src);
      assert.equal(found.length, 1, src);
      assert.match(found[0], /headless/);
    }
    assert.match(
      coreHeadlessProblems("a.ts", "navigator.bluetooth")[0],
      /BluetoothPort/,
    );
  });
  it("passes clean code, a local named window and comments", () => {
    const src = "let window = 0;\nwindow += 1;\n// document.title";
    assert.deepEqual(coreHeadlessProblems("a.ts", src), []);
  });
});

describe("web reaches core by its entry point", () => {
  const entries = coreEntryPoints(
    JSON.stringify({ exports: { ".": "./a", "./recordedBytes": "./b" } }),
  );
  it("reads the entry points from core's exports", () => {
    assert.deepEqual(entries, ["@turbo/core", "@turbo/core/recordedBytes"]);
  });
  it("fails on core internals, naming the public entry point", () => {
    for (const spec of [
      "@turbo/core/src/ride",
      "../../core/src/ride.js",
      "@turbo/core/ride",
    ]) {
      const found = coreImportProblems(
        "w.ts",
        `import { x } from "${spec}";`,
        entries,
      );
      assert.equal(found.length, 1, spec);
      assert.match(found[0], /"@turbo\/core"/);
    }
  });
  it("passes the entry points", () => {
    const src = `import { a } from "@turbo/core";\nimport { b } from "@turbo/core/recordedBytes";`;
    assert.deepEqual(coreImportProblems("w.ts", src, entries), []);
  });
});

describe("hardware stays behind the device port", () => {
  const bad = "const d = await navigator.bluetooth.requestDevice({});";
  it("fails Web Bluetooth outside the adapter", () => {
    const found = devicePortProblems("packages/web/src/App.tsx", bad);
    assert.ok(found.length >= 1);
    assert.match(found[0], /BluetoothPort/);
  });
  it("passes the adapter, tests and clean code", () => {
    assert.deepEqual(
      devicePortProblems("packages/web/src/webBluetooth.ts", bad),
      [],
    );
    assert.deepEqual(devicePortProblems("packages/web/src/a.tsx", "x()"), []);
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
    exists: (path) => path === "docs/adr/0001-x.md" || path === "a/real.ts",
    scripts: ["check"],
    adrs: ["0001"],
  };
  it("passes references that exist", () => {
    const text =
      "See `a/real.ts`, run `pnpm check`, read docs/adr/0001-x.md and ADR 0001.";
    assert.deepEqual(referenceProblems("README.md", text, known), []);
  });
  it("names each missing reference and its file and line", () => {
    const text =
      "ok\n`a/missing.ts` and `pnpm nope` and ADR 0042 and docs/adr/0099-y.md";
    const found = referenceProblems("docs/guide.md", text, known);
    assert.equal(found.length, 4);
    assert.match(found[0], /docs\/guide\.md:2: path "a\/missing\.ts"/);
    assert.match(found.join("\n"), /script "pnpm nope"/);
    assert.match(found.join("\n"), /ADR 0042/);
    assert.match(found.join("\n"), /docs\/adr\/0099-y\.md/);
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
