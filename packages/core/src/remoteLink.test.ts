import { describe, expect, it } from "vitest";
import { linkedPair } from "./remoteLink.js";

describe("the in-memory linked pair", () => {
  it("connects both ends once both have connected", () => {
    const [host, remote] = linkedPair();
    host.connect();
    expect(host.state()).toBe("waiting");
    remote.connect();
    expect(host.state()).toBe("connected");
    expect(remote.state()).toBe("connected");
  });

  it("delivers messages both ways only while connected", () => {
    const [host, remote] = linkedPair();
    const heard: string[] = [];
    remote.onMessage((m) => heard.push(m));
    host.connect();
    host.send("early");
    remote.connect();
    host.send("hello");
    expect(heard).toEqual(["hello"]);
    const back: string[] = [];
    host.onMessage((m) => back.push(m));
    remote.send("pong");
    expect(back).toEqual(["pong"]);
  });

  it("returns the other end to waiting when one closes", () => {
    const [host, remote] = linkedPair();
    host.connect();
    remote.connect();
    const states: string[] = [];
    remote.onState((s) => states.push(s));
    host.close();
    expect(host.state()).toBe("idle");
    expect(states).toEqual(["waiting"]);
  });
});
