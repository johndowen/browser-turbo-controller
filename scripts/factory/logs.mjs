import {
  factoryLogFile,
  followFactoryLog,
  readFactoryLog,
} from "./factorylog.mjs";

export async function logs({ args, out }) {
  const file = factoryLogFile();
  for (const line of readFactoryLog(file).split("\n")) if (line) out(line);
  if (args.includes("--follow") || args.includes("-f")) {
    const controller = new AbortController();
    process.on("SIGINT", () => controller.abort());
    await followFactoryLog(out, file, controller.signal);
  }
  return { ok: true, data: { file } };
}
