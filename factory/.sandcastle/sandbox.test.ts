import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { settingFrom } from "./factorySetting.ts";
import {
  freePort,
  MAX_SOCKET_PATH,
  nativeTmpBase,
  playwrightBrowsersPath,
  sandboxKindFor,
  socketPathLength,
} from "./sandbox.ts";

describe("freePort", () => {
  it("returns a port the OS assigned", async () => {
    const port = await freePort();
    assert.ok(Number.isInteger(port) && port > 0 && port < 65_536);
  });
});

describe("sandboxKindFor", () => {
  it("uses seatbelt on macOS and docker elsewhere when nothing is set", () => {
    assert.deepEqual(sandboxKindFor("darwin", undefined), { kind: "seatbelt" });
    assert.deepEqual(sandboxKindFor("linux", undefined), { kind: "docker" });
    assert.deepEqual(sandboxKindFor("linux", "  "), { kind: "docker" });
  });

  it("lets a clone override the default", () => {
    assert.deepEqual(sandboxKindFor("linux", "bwrap"), { kind: "bwrap" });
    assert.deepEqual(sandboxKindFor("darwin", "docker"), { kind: "docker" });
  });

  it("rejects an unknown sandbox and lists the valid ones", () => {
    const result = sandboxKindFor("darwin", "podman");
    assert.ok("error" in result);
    assert.match(result.error, /seatbelt, bwrap, docker/);
  });
});

describe("playwrightBrowsersPath", () => {
  it("uses each OS's default cache", () => {
    assert.equal(
      playwrightBrowsersPath("darwin", {}, "/Users/x"),
      "/Users/x/Library/Caches/ms-playwright",
    );
    assert.equal(
      playwrightBrowsersPath("linux", {}, "/home/x"),
      "/home/x/.cache/ms-playwright",
    );
  });

  it("honours PLAYWRIGHT_BROWSERS_PATH", () => {
    assert.equal(
      playwrightBrowsersPath(
        "darwin",
        { PLAYWRIGHT_BROWSERS_PATH: "/opt/pw" },
        "/Users/x",
      ),
      "/opt/pw",
    );
  });
});

describe("settingFrom", () => {
  it("reads a key, strips quotes, and ignores other keys", () => {
    const text = 'FACTORY_FILTER=assignee:@me\r\nFACTORY_SANDBOX="bwrap"\n';
    assert.equal(settingFrom(text, "FACTORY_SANDBOX"), "bwrap");
    assert.equal(settingFrom(text, "FACTORY_FILTER"), "assignee:@me");
    assert.equal(settingFrom(text, "MISSING"), undefined);
  });
});

describe("nativeTmpBase", () => {
  const long = "/private/var/folders/yt/0123456789abcdef0123456789abcdef/T";

  it("keeps a macOS temp path that leaves room for the socket", () => {
    assert.deepEqual(nativeTmpBase("darwin", "/private/tmp"), {
      base: "/private/tmp",
    });
  });

  it("moves a long macOS temp path to one that leaves room for the socket", () => {
    assert.ok(socketPathLength(long) > MAX_SOCKET_PATH);
    const result = nativeTmpBase("darwin", long);
    assert.ok("base" in result);
    assert.ok(socketPathLength(result.base) <= MAX_SOCKET_PATH);
  });

  it("leaves other platforms alone", () => {
    assert.deepEqual(nativeTmpBase("linux", long), { base: long });
  });

  it("reports what to change when no short path fits", () => {
    const result = nativeTmpBase("darwin", long, long);
    assert.ok("error" in result);
    assert.match(result.error, /TMPDIR/);
  });
});
