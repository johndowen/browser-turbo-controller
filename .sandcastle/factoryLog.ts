import {
  appendFactoryLog,
  factoryLogFile,
} from "../scripts/factory/factorylog.mjs";

export type LogEntry = {
  type: "start" | "progress" | "output";
  step?: string;
  ticket?: string;
  kind?: "command" | "commit" | "test" | "end";
  text?: string;
  time?: Date;
};

export function writeFactoryLog(
  entry: LogEntry,
  file: string = factoryLogFile(),
): void {
  appendFactoryLog(entry, file);
}
