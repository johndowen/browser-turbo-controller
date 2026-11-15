import { getCache } from "@vercel/functions";
import {
  handleHandshake,
  type MessageStore,
} from "../packages/core/src/handshake.js";

const runtimeCacheStore = (): MessageStore => {
  const cache = getCache();
  return {
    put: (key, value, ttlSeconds) => cache.set(key, value, { ttl: ttlSeconds }),
    async get(key) {
      const found = await cache.get(key);
      return typeof found === "string" ? found : null;
    },
    delete: (key) => cache.delete(key),
  };
};

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const result = await handleHandshake(runtimeCacheStore(), {
      method: request.method,
      key: url.searchParams.get("key"),
      slot: url.searchParams.get("slot"),
      body: request.method === "PUT" ? await request.text() : "",
    });
    return new Response(result.status === 204 ? null : result.body, {
      status: result.status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    });
  },
};
