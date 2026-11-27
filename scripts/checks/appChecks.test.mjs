import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coreEntryPoints,
  coreHeadlessProblems,
  coreImportProblems,
  devicePortProblems,
} from "./coreBoundaries.mjs";
import {
  avoidTerms,
  glossaryProblems,
  newProblems,
  spacingProblems,
  spacingTokens,
} from "./glossaryChecks.mjs";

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
