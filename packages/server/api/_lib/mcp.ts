import type { Identity } from "./auth.js";

export interface McpDeps {
  verify(token: string): Promise<Identity | null>;
}

const reply = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const unauthorized = (origin: string) =>
  new Response(null, {
    status: 401,
    headers: {
      "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp"`,
    },
  });

export const handleMcp = async (
  request: Request,
  deps: McpDeps,
): Promise<Response> => {
  const origin = new URL(request.url).origin;
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/i.exec(header);
  if (!match?.[1]) return unauthorized(origin);
  const identity = await deps.verify(match[1]);
  if (!identity) return unauthorized(origin);
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { allow: "POST" } });
  let message: { id?: unknown; method?: unknown };
  try {
    message = JSON.parse(await request.text());
  } catch {
    return reply(400, {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
  }
  if (message.id === undefined) return new Response(null, { status: 202 });
  const answer = (result: unknown) =>
    reply(200, { jsonrpc: "2.0", id: message.id, result });
  switch (message.method) {
    case "initialize":
      return answer({
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "btc", version: "1.0.0" },
      });
    case "tools/list":
      return answer({ tools: [] });
    case "ping":
      return answer({});
    default:
      return reply(200, {
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32601, message: "Method not found" },
      });
  }
};
