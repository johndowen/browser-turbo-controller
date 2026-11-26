export const SMOKE_TIMEOUT_MS = 15_000;

function timeout(ms) {
  const c = new AbortController();
  setTimeout(() => c.abort(new Error("timed out")), ms).unref?.();
  return c.signal;
}

export async function smokeCheck({
  url,
  sha,
  fetcher = fetch,
  timeoutMs = SMOKE_TIMEOUT_MS,
}) {
  let res;
  try {
    res = await fetcher(url, { signal: timeout(timeoutMs) });
  } catch (e) {
    return { ok: false, reason: `${url} did not answer: ${e?.message ?? e}` };
  }
  if (!res.ok)
    return { ok: false, reason: `${url} answered with status ${res.status}` };
  if (!sha) return { ok: true, reason: "the live site answered" };
  const exposed = await exposedCommit(url, fetcher, timeoutMs);
  if (exposed && exposed !== sha)
    return {
      ok: false,
      reason: `the live site serves ${exposed}, not the deployed ${sha}`,
    };
  return {
    ok: true,
    reason: exposed
      ? `the live site serves the deployed commit ${sha}`
      : "the live site answered and exposes no commit",
  };
}

async function exposedCommit(url, fetcher, timeoutMs) {
  try {
    const res = await fetcher(new URL("/version.json", url).href, {
      signal: timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body?.commit === "string" ? body.commit : null;
  } catch {
    return null;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.LIVE_SITE_URL;
  const result = await smokeCheck({ url, sha: process.env.SHA });
  console.log(
    `Smoke check ${result.ok ? "passed" : "FAILED"}: ${result.reason}`,
  );
  process.exit(result.ok ? 0 : 1);
}
