const API = "https://api.getport.io/v1";
const CREDENTIALS = ["PORT_CLIENT_ID", "PORT_CLIENT_SECRET"];

export function missingCredentials(env) {
  return CREDENTIALS.filter((name) => !env[name]?.trim());
}

export function requireCredentials(env) {
  const missing = missingCredentials(env);
  if (missing.length) {
    throw new Error(
      `Port credential missing: ${missing.join(", ")}. Add it as a repo secret and in the factory env file.`,
    );
  }
}

export function redact(text, env) {
  let out = String(text);
  for (const name of CREDENTIALS) {
    const value = env[name];
    if (value?.trim()) out = out.split(value).join("[redacted]");
  }
  return out;
}

export function createClient(env, fetchImpl = fetch) {
  requireCredentials(env);
  let token;
  async function call(method, path, body) {
    if (!token) {
      const auth = await fetchImpl(`${API}/auth/access_token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId: env.PORT_CLIENT_ID,
          clientSecret: env.PORT_CLIENT_SECRET,
        }),
      });
      if (!auth.ok)
        throw new Error(`Port sign-in failed with status ${auth.status}`);
      token = (await auth.json()).accessToken;
    }
    const res = await fetchImpl(`${API}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 404 && method === "GET") return null;
    if (!res.ok) {
      const reason = redact(await res.text().catch(() => ""), env).trim();
      throw new Error(
        `Port ${method} ${path} failed with status ${res.status}${reason ? `: ${reason.slice(0, 1000)}` : ""}`,
      );
    }
    return res.json();
  }
  return { call };
}
