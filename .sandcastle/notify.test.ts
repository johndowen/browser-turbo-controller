import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectPlatform,
  type NotifyDeps,
  notifyWith,
  redact,
  type Sender,
} from "./notify.ts";

function deps(platform: NotifyDeps["platform"], ok = true) {
  const sent: Sender[] = [];
  const log: string[] = [];
  const comments: string[] = [];
  const d: NotifyDeps = {
    platform,
    env: {},
    send: (s) => {
      sent.push(s);
      return ok;
    },
    appendLog: (l) => log.push(l),
    commentOn: (_t, b) => comments.push(b),
    now: () => new Date("2026-01-01T00:00:00Z"),
  };
  return { d, sent, log, comments };
}

describe("notifyOwner platforms", () => {
  it("detects wsl, macos and linux", () => {
    assert.equal(
      detectPlatform("linux", { WSL_DISTRO_NAME: "Ubuntu" }, ""),
      "wsl",
    );
    assert.equal(
      detectPlatform("linux", {}, "Linux microsoft-standard"),
      "wsl",
    );
    assert.equal(detectPlatform("darwin", {}, ""), "macos");
    assert.equal(detectPlatform("linux", {}, "Linux"), "linux");
  });
  it("sends a Windows toast through powershell on WSL", () => {
    const t = deps("wsl");
    assert.equal(notifyWith("#1 held: merge it", undefined, t.d).sent, true);
    assert.equal(t.sent[0]?.command, "powershell.exe");
    assert.ok(String(t.sent[0]?.args.join(" ")).includes("#1 held: merge it"));
  });
  it("sends through osascript on macOS", () => {
    const t = deps("macos");
    notifyWith('PR "7" held', undefined, t.d);
    assert.equal(t.sent[0]?.command, "osascript");
  });
  it("sends through notify-send on Linux", () => {
    const t = deps("linux");
    notifyWith("stopped", undefined, t.d);
    assert.deepEqual(t.sent[0], {
      command: "notify-send",
      args: ["Factory", "stopped"],
    });
  });
  it("still logs the message when no desktop notification can be sent", () => {
    const t = deps("linux", false);
    const r = notifyWith("supervisor stopped", undefined, t.d);
    assert.equal(r.sent, false);
    assert.ok(String(t.log[0]).includes("supervisor stopped"));
  });
  it("uses a custom command when set", () => {
    const t = deps("linux");
    t.d.env = { FACTORY_NOTIFY_CMD: "mycmd" };
    notifyWith("hi", undefined, t.d);
    assert.deepEqual(t.sent[0], { command: "mycmd", args: ["hi"] });
  });
  it("comments on the ticket", () => {
    const t = deps("linux");
    notifyWith("hi", "5", t.d);
    assert.deepEqual(t.comments, ["hi"]);
  });
});

describe("notification secrets", () => {
  it("never carries a token value", () => {
    const t = deps("linux");
    t.d.env = { MY_API_TOKEN: "abcdef123456" };
    notifyWith(
      "failed with abcdef123456 and ghp_abcdefgh12345678 and Bearer xyz123456789 GH_TOKEN=foo12345",
      "5",
      t.d,
    );
    const all = JSON.stringify([t.sent, t.log, t.comments]);
    for (const secret of [
      "abcdef123456",
      "ghp_abcdefgh12345678",
      "xyz123456789",
      "foo12345",
    ]) {
      assert.ok(!String(all).includes(secret));
    }
    assert.equal(redact("plain text"), "plain text");
  });
});
