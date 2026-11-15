import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { handleHandshake, memoryMessageStore } from "../core/src/handshake.js";

const PATH = "/api/handshake";

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

export function handshakePlugin(): Plugin {
  const store = memoryMessageStore(() => Date.now());
  const middleware = async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== PATH) return next();
    const result = await handleHandshake(store, {
      method: req.method ?? "GET",
      key: url.searchParams.get("key"),
      slot: url.searchParams.get("slot"),
      body: req.method === "PUT" ? await readBody(req) : "",
    });
    res.statusCode = result.status;
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    res.end(result.status === 204 ? undefined : result.body);
  };
  return {
    name: "handshake",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}
