import { del, get, list, put } from "@vercel/blob";
import { type AccountBlobs, ridePrefixFor } from "./account.js";
import type { RideBlobs } from "./rides.js";

export const vercelRideBlobs = (token: string): RideBlobs => ({
  async put(pathname, data) {
    await put(pathname, Buffer.from(data), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/gzip",
      token,
    });
  },
  async get(pathname) {
    const found = await get(pathname, { access: "private", token });
    if (found?.statusCode !== 200) return null;
    return new Uint8Array(await new Response(found.stream).arrayBuffer());
  },
  async list(prefix = "rides/") {
    const out: { pathname: string; uploadedAt: number }[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, token });
      for (const b of page.blobs)
        out.push({ pathname: b.pathname, uploadedAt: b.uploadedAt.getTime() });
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  },
  async remove(pathnames) {
    await del(pathnames, { token });
  },
});

export const vercelAccountBlobs = (token: string): AccountBlobs => ({
  async removeAllFor(userId) {
    let cursor: string | undefined;
    do {
      const page = await list({
        prefix: ridePrefixFor(userId),
        cursor,
        token,
      });
      if (page.blobs.length > 0)
        await del(
          page.blobs.map((b) => b.pathname),
          { token },
        );
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  },
});
