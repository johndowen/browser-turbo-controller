import type { RideFacts } from "@turbo/core";
import { DebriefFailure, debriefRefusal } from "./debriefCheck.js";

export const DEBRIEF_MODEL = "@cf/zai-org/glm-4.7-flash";
const TIMEOUT_MS = 25_000;
const INPUT_NEURONS_PER_MILLION = 5500;
const OUTPUT_NEURONS_PER_MILLION = 36_400;

export interface DebriefAi {
  run(
    model: string,
    inputs: unknown,
    options?: { signal?: AbortSignal },
  ): Promise<unknown>;
}

const SYSTEM = [
  "You are a cycling coach writing a short debrief of one Ride.",
  "Use only the numbers in the user's JSON. Do not invent any.",
  "Copy each number exactly as given; do not add, subtract, average or round numbers together.",
  "Say nothing about anything the JSON does not give.",
  "Write times as seconds under a minute, whole minutes (rounded down) under an hour, then hours and minutes.",
  "Quote cadence in rpm whenever you mention cadence or leg speed.",
  'Answer as JSON in four parts: "summary" (at most 600 characters: the type of Ride and where its time went), "bests" (at most 300 characters: the bests), "built" (at most 300 characters: what it built, linking endurance to its benefits and to enduranceBase when given), "takeaway" (at most 300 characters), and "suggestedWorkoutIds" (an array, empty when none fits).',
].join(" ");

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    bests: { type: "string" },
    built: { type: "string" },
    takeaway: { type: "string" },
    suggestedWorkoutIds: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "bests", "built", "takeaway", "suggestedWorkoutIds"],
};

export { DebriefFailure };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const count = (v: unknown) => (typeof v === "number" ? v : 0);

export const workersAiDebriefWriter =
  (ai: DebriefAi) =>
  async (facts: RideFacts): Promise<unknown> => {
    const reply = await ai
      .run(
        DEBRIEF_MODEL,
        {
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: JSON.stringify(facts) },
          ],
          chat_template_kwargs: { enable_thinking: false },
          response_format: {
            type: "json_schema",
            json_schema: { name: "debrief", schema: SCHEMA },
          },
        },
        { signal: AbortSignal.timeout(TIMEOUT_MS) },
      )
      .catch((error: unknown) => {
        const name = isRecord(error) ? error.name : undefined;
        throw name === "TimeoutError" || name === "AbortError"
          ? new DebriefFailure("timeout")
          : error;
      });
    if (!isRecord(reply) || !Array.isArray(reply.choices))
      throw new DebriefFailure("no-answer");
    const choice: unknown = reply.choices[0];
    if (!isRecord(choice) || choice.finish_reason !== "stop")
      throw new DebriefFailure("cut-off");
    const message = choice.message;
    if (!isRecord(message) || typeof message.content !== "string")
      throw new DebriefFailure("no-json");
    let parsed: unknown;
    try {
      parsed = JSON.parse(message.content);
    } catch {
      throw new DebriefFailure("no-json");
    }
    const usage = isRecord(reply.usage) ? reply.usage : {};
    const input = count(usage.prompt_tokens);
    const output = count(usage.completion_tokens);
    const neurons =
      Math.round(
        ((input * INPUT_NEURONS_PER_MILLION +
          output * OUTPUT_NEURONS_PER_MILLION) /
          1_000_000) *
          100,
      ) / 100;
    console.log(JSON.stringify({ debriefTokens: { input, output, neurons } }));
    if (
      !isRecord(parsed) ||
      typeof parsed.summary !== "string" ||
      typeof parsed.takeaway !== "string"
    )
      throw new DebriefFailure("no-json");
    const refusal = debriefRefusal(
      {
        summary: parsed.summary,
        takeaway: parsed.takeaway,
        bests: typeof parsed.bests === "string" ? parsed.bests : undefined,
        built: typeof parsed.built === "string" ? parsed.built : undefined,
      },
      facts,
    );
    if (refusal) throw new DebriefFailure("refused", refusal);
    return parsed;
  };
