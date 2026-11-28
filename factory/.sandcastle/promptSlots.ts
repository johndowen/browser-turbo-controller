import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { factoryFile, factoryRel } from "../scripts/packageRoot.mjs";

export const PROMPT_NAMES = [
  "plan",
  "implement",
  "review",
  "merge",
  "browser-fix",
] as const;

export type PromptName = (typeof PROMPT_NAMES)[number];

export const BASELINE_DIR = factoryFile(".sandcastle/prompts");
const SLOT_DIR = ".sandcastle/project/prompts";
const RENDERED_DIR = ".sandcastle/rendered";

const SLOT_MARKER = /\[\[slot:([a-z_]+)\]\]/g;
const FACTORY_PATH = /\[\[factory:([^\]\s]+)\]\]/g;
const SLOT_FILE = /^([a-z_]+)\.md$/;

export function promptPath(name: PromptName): string {
  return `./${RENDERED_DIR}/${name}-prompt.md`;
}

function slotsOf(baseline: string): string[] {
  return [...baseline.matchAll(SLOT_MARKER)].map((m) => m[1] as string);
}

export function renderPrompt(
  name: string,
  baseline: string,
  slots: Record<string, string>,
): string {
  const declared = new Set(slotsOf(baseline));
  for (const slot of Object.keys(slots)) {
    if (!declared.has(slot)) {
      throw new Error(`prompt ${name}: unknown slot ${slot}`);
    }
  }
  return baseline
    .replace(
      new RegExp(`^${SLOT_MARKER.source}\\n`, "gm"),
      (_, slot: string) => (slot in slots ? `${slots[slot]}\n` : ""),
    )
    .replace(SLOT_MARKER, (_, slot: string) => slots[slot] ?? "")
    .replace(FACTORY_PATH, (_, path: string) => factoryRel(path));
}

function readSlots(name: string, slotRoot: string): Record<string, string> {
  const dir = join(slotRoot, name);
  if (!existsSync(dir)) return {};
  const slots: Record<string, string> = {};
  for (const file of readdirSync(dir)) {
    const match = SLOT_FILE.exec(file);
    if (!match) {
      throw new Error(`prompt ${name}: unknown slot ${file}`);
    }
    slots[match[1] as string] = readFileSync(join(dir, file), "utf8").replace(
      /\n$/,
      "",
    );
  }
  return slots;
}

export function renderProjectPrompt(
  name: PromptName,
  baselineDir = BASELINE_DIR,
  slotRoot = SLOT_DIR,
): string {
  const baseline = readFileSync(join(baselineDir, `${name}.md`), "utf8");
  return renderPrompt(name, baseline, readSlots(name, slotRoot));
}

export function renderAllPrompts(
  baselineDir = BASELINE_DIR,
  slotRoot = SLOT_DIR,
  outDir = RENDERED_DIR,
): void {
  const rendered = PROMPT_NAMES.map(
    (name) => [name, renderProjectPrompt(name, baselineDir, slotRoot)] as const,
  );
  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of rendered) {
    writeFileSync(join(outDir, `${name}-prompt.md`), text);
  }
}
