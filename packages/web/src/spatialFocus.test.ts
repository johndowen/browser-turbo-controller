import { describe, expect, it } from "vitest";
import { type Box, pickNext } from "./spatialFocus.js";

const box = (left: number, top: number): Box => ({
  left,
  top,
  width: 100,
  height: 30,
});

describe("spatial focus", () => {
  const from = box(200, 200);
  const others = [
    box(0, 200),
    box(400, 200),
    box(200, 100),
    box(200, 300),
    box(420, 40),
  ];

  it("moves to the nearest control in each direction", () => {
    expect(pickNext(from, others, "left")).toBe(0);
    expect(pickNext(from, others, "right")).toBe(1);
    expect(pickNext(from, others, "up")).toBe(2);
    expect(pickNext(from, others, "down")).toBe(3);
  });

  it("prefers a control in line over a nearer one off to the side", () => {
    expect(pickNext(from, [box(230, 330), box(200, 420)], "down")).toBe(0);
    expect(pickNext(from, [box(330, 300), box(200, 420)], "down")).toBe(1);
  });

  it("returns null when nothing lies that way", () => {
    expect(pickNext(from, [box(0, 200)], "right")).toBeNull();
    expect(pickNext(from, [], "up")).toBeNull();
  });
});
