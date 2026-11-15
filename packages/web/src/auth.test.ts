import { describe, expect, it, vi } from "vitest";
import { type AuthClient, deleteAccountData, fetchWhoAmI } from "./auth.js";

const client = (token: string | null | Error): AuthClient => ({
  user: () => null,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
  token: async () => {
    if (token instanceof Error) throw token;
    return token;
  },
});

describe("fetchWhoAmI", () => {
  it("sends the session token and returns the Rider's identity", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ userId: "user_1" }),
    );
    expect(await fetchWhoAmI(client("t"), fetcher)).toEqual({
      userId: "user_1",
    });
    expect(fetcher).toHaveBeenCalledWith("/api/me", {
      headers: { Authorization: "Bearer t" },
    });
  });

  it("answers null without calling the server when signed out", async () => {
    const fetcher = vi.fn<typeof fetch>();
    expect(await fetchWhoAmI(client(null), fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("answers null when the server refuses, is unreachable or the token fails", async () => {
    const refuse = async () => new Response("no", { status: 401 });
    expect(await fetchWhoAmI(client("t"), refuse)).toBeNull();
    const down = async () => {
      throw new TypeError("offline");
    };
    expect(await fetchWhoAmI(client("t"), down)).toBeNull();
    expect(await fetchWhoAmI(client(new Error("expired")), down)).toBeNull();
  });
});

describe("deleteAccountData", () => {
  it("sends a DELETE with the session token", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ ok: true }),
    );
    await deleteAccountData(client("t"), fetcher);
    expect(fetcher).toHaveBeenCalledWith("/api/account", {
      method: "DELETE",
      headers: { Authorization: "Bearer t" },
    });
  });

  it("fails without calling the server when signed out", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(deleteAccountData(client(null), fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fails when the server refuses or is unreachable", async () => {
    await expect(
      deleteAccountData(
        client("t"),
        async () => new Response("", { status: 503 }),
      ),
    ).rejects.toThrow("Try again");
    await expect(
      deleteAccountData(client("t"), async () => {
        throw new TypeError("offline");
      }),
    ).rejects.toThrow("connection");
  });
});
