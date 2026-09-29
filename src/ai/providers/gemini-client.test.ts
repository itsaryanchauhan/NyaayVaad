import { describe, expect, it, vi } from "vitest";

import { GeminiClient } from "@/ai/providers/gemini-client";

const input = { system: "system", user: "user", responseJsonSchema: { type: "object" } };

describe("GeminiClient safe failures", () => {
  it.each([
    [400, "PROVIDER_MALFORMED_REQUEST"],
    [401, "PROVIDER_AUTHENTICATION"],
    [429, "PROVIDER_RATE_LIMITED"],
    [503, "PROVIDER_UNAVAILABLE"],
  ] as const)("maps HTTP %s to %s without leaking the response", async (status, code) => {
    const client = new GeminiClient({
      apiKey: "secret", model: "model", timeoutMs: 1_000, maxRetries: 0,
      fetch: vi.fn(async () => new Response('{"error":{"status":"INVALID_ARGUMENT","message":"private"}}', { status })),
    });
    const caught = await client.generateJson(input).catch((error: unknown) => error);
    expect(caught).toMatchObject({ code });
    expect((caught as Error).message).not.toContain("private");
  });
});
