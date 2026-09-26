import { describe, expect, it } from "vitest";

import { getOptionalUserFrom, requireUserFrom } from "@/lib/auth/user";

describe("authentication helpers", () => {
  it("returns null when Supabase has no authenticated user", async () => {
    const client = {
      auth: {
        getUser: async () => ({ data: { user: null }, error: null }),
      },
    };

    await expect(getOptionalUserFrom(client)).resolves.toBeNull();
  });

  it("returns the verified Supabase user", async () => {
    const user = { id: "8beacbf3-a61b-4487-a10f-e22a34183740", email: "person@example.com" };
    const client = {
      auth: {
        getUser: async () => ({ data: { user }, error: null }),
      },
    };

    await expect(requireUserFrom(client)).resolves.toEqual(user);
  });

  it("throws a typed unauthenticated error instead of trusting missing cookies", async () => {
    const client = {
      auth: {
        getUser: async () => ({ data: { user: null }, error: new Error("invalid jwt") }),
      },
    };

    await expect(requireUserFrom(client)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      status: 401,
    });
  });
});
