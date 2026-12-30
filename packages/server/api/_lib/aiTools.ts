import type { Auth, Identity } from "./auth.js";

export interface AiTool {
  readonly clientId: string;
  readonly name: string;
  readonly lastUsedAt: number;
}

export interface AiToolsDb {
  list(userId: string): Promise<AiTool[]>;
  get(
    userId: string,
    clientId: string,
  ): Promise<{ name: string; removed: boolean } | null>;
  put(userId: string, tool: AiTool): Promise<void>;
  remove(userId: string, clientId: string): Promise<boolean>;
}

export const aiToolGate =
  (
    db: AiToolsDb,
    appName: (clientId: string) => Promise<string>,
    now: () => number,
  ) =>
  async (identity: Identity): Promise<boolean> => {
    const { userId, clientId } = identity;
    if (!clientId) return true;
    const known = await db.get(userId, clientId);
    if (known?.removed) return false;
    const name = known?.name || (await appName(clientId));
    await db.put(userId, { clientId, name, lastUsedAt: now() });
    return true;
  };

export interface AiToolsResponse {
  readonly status: number;
  readonly body: unknown;
}

export const handleAiTools = async (
  req: {
    method: string;
    authorization: string | undefined;
    query: { clientId?: string | undefined };
  },
  deps: { auth: Auth; db: AiToolsDb },
): Promise<AiToolsResponse> => {
  const token = /^Bearer (.+)$/.exec(req.authorization ?? "")?.[1];
  if (!token) return { status: 401, body: { error: "Sign in required." } };
  const identity = await deps.auth.verify(token);
  if (!identity) return { status: 401, body: { error: "Sign in required." } };
  if (req.method !== "GET" && req.method !== "DELETE")
    return { status: 405, body: { error: "Not allowed." } };
  try {
    if (req.method === "GET")
      return {
        status: 200,
        body: { tools: await deps.db.list(identity.userId) },
      };
    const { clientId } = req.query;
    if (!clientId) return { status: 400, body: { error: "Bad change." } };
    return (await deps.db.remove(identity.userId, clientId))
      ? { status: 200, body: { ok: true } }
      : { status: 404, body: { error: "No such AI tool." } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
};
