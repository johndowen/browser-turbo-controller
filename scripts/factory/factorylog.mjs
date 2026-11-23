import {
  appendFileSync,
  existsSync,
  readFileSync,
  statSync,
  unwatchFile,
  watchFile,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const LINE_TYPES = ["start", "progress", "output"];
export const PROGRESS_KINDS = ["command", "commit", "test", "end"];

export function factoryLogFile() {
  return process.env.FACTORY_LOG || join(homedir(), "factory.log");
}

export function formatLine({ type, step, ticket, kind, text, time }) {
  if (!LINE_TYPES.includes(type)) throw new Error(`unknown line type ${type}`);
  if (type === "progress" && !PROGRESS_KINDS.includes(kind)) {
    throw new Error(`unknown progress kind ${kind}`);
  }
  const clean = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const head = [
    (time ?? new Date()).toISOString(),
    type,
    step ?? "-",
    ticket ? `#${ticket}` : "-",
  ];
  if (type === "progress") head.push(kind);
  return `${head.join(" ")} ${clean}`.trimEnd();
}

export function appendFactoryLog(entry, file = factoryLogFile()) {
  appendFileSync(file, `${formatLine(entry)}\n`);
}

export function parseLine(line) {
  const m = line.match(/^(\S+) (start|progress|output) (\S+) (\S+) ?(.*)$/);
  if (!m) return undefined;
  const [, time, type, step, ticket, rest] = m;
  if (type !== "progress") return { time, type, step, ticket, text: rest };
  const [kind, ...text] = rest.split(" ");
  return { time, type, step, ticket, kind, text: text.join(" ") };
}

export function newestProgressAgeSeconds(text, now = new Date()) {
  let newest;
  for (const line of text.split("\n")) {
    const p = parseLine(line);
    if (p?.type === "progress") newest = p;
  }
  if (!newest) return undefined;
  return Math.max(0, Math.round((now - new Date(newest.time)) / 1000));
}

export function readFactoryLog(file = factoryLogFile()) {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

export function followFactoryLog(out, file = factoryLogFile(), signal) {
  let size = existsSync(file) ? statSync(file).size : 0;
  const onChange = () => {
    if (!existsSync(file)) return;
    const text = readFileSync(file, "utf8");
    if (text.length > size) {
      for (const l of text.slice(size).split("\n")) if (l) out(l);
    }
    size = text.length;
  };
  watchFile(file, { interval: 200 }, onChange);
  return new Promise((resolve) => {
    signal?.addEventListener("abort", () => {
      unwatchFile(file, onChange);
      resolve();
    });
  });
}
