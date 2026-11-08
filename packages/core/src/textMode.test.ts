// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  analyseText,
  type LineAnalysis,
  quickAddText,
  suggestAt,
  type TextToken,
} from "./index.js";

const pieces = (line: LineAnalysis): string[] =>
  line.tokens.map(
    (t: TextToken) => `${t.kind}:${line.text.slice(t.start, t.end)}`,
  );

describe("Text mode highlighting", () => {
  it("marks labels, durations, powers, Ramps and repeats as the parser reads them", () => {
    const lines = analyseText(
      "Sets 10x\n-20s 150%\n- 1m ramp 30-80%\n-3m 250w\nWarmup",
      200,
    );
    expect(pieces(lines[0]!)).toEqual(["label:Sets", "repeat:10x"]);
    expect(pieces(lines[1]!)).toEqual(["dash:-", "duration:20s", "power:150%"]);
    expect(pieces(lines[2]!)).toEqual([
      "dash:-",
      "duration:1m",
      "ramp:ramp",
      "power:30-80%",
    ]);
    expect(pieces(lines[3]!)).toEqual(["dash:-", "duration:3m", "power:250w"]);
    expect(pieces(lines[4]!)).toEqual(["label:Warmup"]);
  });

  it("treats 5x8 threshold as a plain label", () => {
    expect(pieces(analyseText("5x8 threshold", 200)[0]!)).toEqual([
      "label:5x8 threshold",
    ]);
  });

  it("keeps one entry per line, including blank lines", () => {
    expect(analyseText("-1m 50%\n\n-1m 60%", 200)).toHaveLength(3);
  });
});

describe("Text mode per-line readout", () => {
  it("shows the time and watts of each Step at the FTP, a Ramp as a range", () => {
    const lines = analyseText("-10m 50%\n-1m30s ramp 40-80%\n-5m 250w", 200);
    expect(lines[0]!.readout).toEqual({ time: "10:00", power: "100 W" });
    expect(lines[1]!.readout).toEqual({ time: "1:30", power: "80-160 W" });
    expect(lines[2]!.readout).toEqual({ time: "5:00", power: "250 W" });
  });

  it("shows percent without an FTP, and no watts figure for a watts Step", () => {
    const lines = analyseText("-10m 50%\n-5m 250w", null);
    expect(lines[0]!.readout).toEqual({ time: "10:00", power: "50%" });
    expect(lines[1]!.readout).toEqual({ time: "5:00", power: "250 W" });
  });

  it("reads a repeated Step once, for a single pass", () => {
    const lines = analyseText("10x\n-20s 150%\n-40s 50%", 200);
    expect(lines[1]!.readout).toEqual({ time: "0:20", power: "300 W" });
  });

  it("has no readout on labels, blank lines or lines with errors", () => {
    const lines = analyseText("Main\n\n-10x 50%", 200);
    expect(lines.map((l) => l.readout)).toEqual([null, null, null]);
  });
});

describe("Text mode inline errors", () => {
  it("puts each error message on the offending line", () => {
    const lines = analyseText("Main\n-10m 50%\n-abc 60%\n-5m fast", 200);
    expect(lines[2]!.error).toContain("not a duration");
    expect(lines[3]!.error).toContain("not a target");
    expect(lines[0]!.error).toBeNull();
    expect(lines[1]!.error).toBeNull();
  });

  it("flags a repeat with no Steps on its own line", () => {
    expect(analyseText("3x\n\n-1m 50%", 200)[0]!.error).toContain("no Steps");
  });

  it("shows no readout for any line when another line is wrong, except valid Steps", () => {
    const lines = analyseText("-10m 50%\n-abc 60%", 200);
    expect(lines[0]!.readout).toEqual({ time: "10:00", power: "100 W" });
    expect(lines[1]!.error).not.toBeNull();
  });
});

describe("Text mode suggestions", () => {
  it("offers durations after the dash", () => {
    const s = suggestAt("-", 1, 200);
    expect(s.map((c) => c.label)).toEqual(
      expect.arrayContaining(["30s", "1m", "5m", "10m"]),
    );
    expect(s[0]!.replaceFrom).toBe(1);
  });

  it("completes a typed number into a duration", () => {
    const s = suggestAt("-5", 2, 200);
    expect(s.map((c) => c.label)).toEqual(["5s", "5m"]);
    expect(s[0]!.replaceFrom).toBe(1);
  });

  it("offers powers once a duration is followed by a space", () => {
    const s = suggestAt("-5m ", 4, 200);
    const labels = s.map((c) => c.label);
    expect(labels).toEqual(
      expect.arrayContaining(["55%", "90%", "ramp 30-80%"]),
    );
    expect(s[0]!.replaceFrom).toBe(4);
  });

  it("completes a typed number into a power, including watts", () => {
    expect(suggestAt("-5m 95", 6, 200).map((c) => c.label)).toEqual([
      "95%",
      "95w",
    ]);
  });

  it("suggests nothing for labels, a finished power or an unreadable duration", () => {
    expect(suggestAt("Warmup", 6, 200)).toEqual([]);
    expect(suggestAt("-5m 95%", 7, 200)).toEqual([]);
    expect(suggestAt("-abc ", 5, 200)).toEqual([]);
  });

  it("only looks at the text before the caret", () => {
    expect(suggestAt("-5m 95%", 4, 200).length).toBeGreaterThan(0);
  });
});

describe("Text mode quick-add", () => {
  it("only appends: the typed text is never rewritten", () => {
    const typed = "Main\n-10m   60%\n\n  -5m 250w   ";
    for (const kind of [
      "step",
      "ramp",
      "repeat",
      "warmup",
      "cooldown",
    ] as const) {
      expect(quickAddText(typed, kind).text.startsWith(typed)).toBe(true);
    }
  });

  it("inserts lines the parser reads", () => {
    for (const kind of [
      "step",
      "ramp",
      "repeat",
      "warmup",
      "cooldown",
    ] as const) {
      const added = quickAddText("Main\n-10m 60%\n", kind).text;
      expect(analyseText(added, 200).every((l) => l.error === null)).toBe(true);
    }
    expect(quickAddText("", "warmup").text).toBe("Warmup\n-10m ramp 40-70%\n");
  });

  it("keeps a Step added after a repeat out of the repeat", () => {
    const added = quickAddText("5x\n-1m 110%\n-1m 55%\n", "step").text;
    const lines = analyseText(added, 200);
    expect(lines[4]!.readout).not.toBeNull();
    expect(added).toContain("\n\n-5m 60%");
  });

  it("reports the line the added text starts on", () => {
    expect(quickAddText("Main\n-10m 60%", "step").line).toBe(3);
  });
});
