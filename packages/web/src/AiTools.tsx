import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Section } from "./components.js";
import { askConfirm } from "./confirm.js";

interface AiTool {
  readonly clientId: string;
  readonly name: string;
  readonly lastUsedAt: number;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null
    ? Object.fromEntries(Object.entries(v))
    : {};

export async function fetchAiTools(
  fetcher: typeof fetch,
  token: string,
): Promise<AiTool[]> {
  const response = await fetcher("/api/ai-tools", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`/api/ai-tools ${response.status}`);
  const body = asRecord(await response.json());
  return (Array.isArray(body.tools) ? body.tools : []).map((t): AiTool => {
    const o = asRecord(t);
    return {
      clientId: String(o.clientId),
      name: String(o.name),
      lastUsedAt: Number(o.lastUsedAt),
    };
  });
}

export async function removeAiTool(
  fetcher: typeof fetch,
  token: string,
  clientId: string,
): Promise<void> {
  const response = await fetcher(
    `/api/ai-tools?clientId=${encodeURIComponent(clientId)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error(`/api/ai-tools ${response.status}`);
}

const labelOf = (tool: AiTool) => tool.name || "Unnamed AI tool";

export function AiToolsSection({
  token,
  fetcher = fetch,
}: {
  token: () => Promise<string | null>;
  fetcher?: typeof fetch;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["ai-tools"],
    queryFn: async (): Promise<AiTool[]> => {
      const t = await token();
      if (!t) throw new Error("Sign in required.");
      return fetchAiTools(fetcher, t);
    },
    retry: false,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [moved, setMoved] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (moved === 0) return;
    if (list.current) list.current.focus();
    else body.current?.closest("details")?.querySelector("summary")?.focus();
  }, [moved]);

  const remove = async (tool: AiTool) => {
    const label = labelOf(tool);
    const yes = await askConfirm(
      `Remove ${label}? btc stops answering it from now on. Its approval stays with the sign-in service.`,
      { confirm: "Remove" },
    );
    if (!yes) return;
    setBusy(tool.clientId);
    setFailed(null);
    try {
      const t = await token();
      if (!t) throw new Error("Sign in required.");
      await removeAiTool(fetcher, t, tool.clientId);
      client.setQueryData<AiTool[]>(["ai-tools"], (old) =>
        (old ?? []).filter((x) => x.clientId !== tool.clientId),
      );
      setMoved((n) => n + 1);
    } catch {
      setFailed(`${label} could not be removed. Try again.`);
    } finally {
      setBusy(null);
    }
  };

  const tools = query.data;
  let listing: ReactNode;
  if (query.isError) {
    listing = <p role="alert">Your AI tools could not be loaded.</p>;
  } else if (!tools) {
    listing = (
      <p role="status" className="muted">
        Loading AI tools…
      </p>
    );
  } else if (tools.length === 0) {
    listing = <p className="muted">No AI tool has used your account.</p>;
  } else {
    listing = (
      <ul className="ai-tools" ref={list} tabIndex={-1}>
        {tools.map((tool) => (
          <li className="ai-tools__item" key={tool.clientId}>
            <span className="ai-tools__label">
              {labelOf(tool)}
              <br />
              <span className="muted">
                Last used {new Date(tool.lastUsedAt).toLocaleString()}
              </span>
            </span>
            <Button
              compact
              aria-label={`Remove ${labelOf(tool)}`}
              disabled={busy === tool.clientId}
              aria-busy={busy === tool.clientId}
              onClick={() => void remove(tool)}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Section title="AI tools">
      <div ref={body}>
        <p className="muted">
          AI tools that have read your btc account. A tool you approved that has
          not used your account yet is not shown.
        </p>
        <p className="muted">
          Remove stops a tool at btc. Its approval stays with the sign-in
          service, where you can remove it too.
        </p>
        {listing}
        {failed ? <p role="alert">{failed}</p> : null}
      </div>
    </Section>
  );
}
