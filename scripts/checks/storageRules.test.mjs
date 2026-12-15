import { describe, it } from "node:test";
import { expect } from "./expectShim.mjs";
import { storageDocProblems, storageKeysWritten } from "./storageRules.mjs";

describe("storage inventory check", () => {
  it("finds keys declared as constants, direct calls and default names", () => {
    const keys = storageKeysWritten(
      `const KEY = "a";\nlocalStorage.setItem("b", "1");\nconst DB_NAME = "c";\nconst WORKOUTS = "d";\noptions.name ?? "e"`,
    );
    expect([...keys].sort()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("fails for a key the document does not list", () => {
    const problems = storageDocProblems("| `a` | x |", [
      ["f.ts", `const KEY = "a";\nconst OTHER_KEY = "new-key";`],
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("new-key");
  });

  it("passes when every key is listed", () => {
    expect(
      storageDocProblems("`a` `b`", [
        ["f.ts", `const KEY = "a";\nsessionStorage.setItem("b","1")`],
      ]),
    ).toEqual([]);
  });
});
