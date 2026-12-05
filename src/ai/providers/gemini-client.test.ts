import { describe, expect, it, vi } from "vitest";

import { GeminiClient } from "@/ai/providers/gemini-client";

const input = { system: "system", user: "user", responseJsonSchema: { type: "object" } };

describe("GeminiClient safe failures", () => {
  it("sends an explicit supported thinking level without changing the requested schema", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })));
    const client = new GeminiClient({ apiKey: "secret", model: "gemini-3.5-flash", timeoutMs: 1000, thinkingLevel: "LOW", fetch: fetcher });
    await client.generateJson(input);
    const body = JSON.parse((fetcher.mock.calls[0] as unknown as [unknown, RequestInit])[1].body as string);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(body.generationConfig.responseJsonSchema).toEqual(input.responseJsonSchema);
  });
  it("fails safely instead of sleeping beyond the shared report deadline", async () => {
    const sleep = vi.fn(async () => {});
    const client = new GeminiClient({
      apiKey: "secret", model: "model", timeoutMs: 60_000,
      deadlineAt: Date.now() + 1000, sleep,
      fetch: vi.fn(async () => new Response("{}", { status: 429, headers: { "Retry-After": "3" } })),
    });
    await expect(client.generateJson(input)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    expect(sleep).not.toHaveBeenCalled();
  });
  it.each([
    [new Response("{}", { status: 429, headers: { "Retry-After": "3" } }), 3000],
    [new Response(JSON.stringify({ error: { details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "45s" }] } }), { status: 429 }), 45000],
  ])("waits for the provider's rate-limit window before retrying", async (limited, delay) => {
    const sleep = vi.fn(async () => {});
    const fetch = vi.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
    })));
    const client = new GeminiClient({ apiKey: "secret", model: "model", timeoutMs: 1000, fetch, sleep });
    await expect(client.generateJson(input)).resolves.toMatchObject({ value: { ok: true } });
    expect(sleep).toHaveBeenCalledWith(delay);
  });
  it("gives temporary server failures a bounded recovery window", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(new Response("{}", { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })));
    const sleep = vi.fn(async () => {});
    const client = new GeminiClient({ apiKey: "secret", model: "model", timeoutMs: 60000, fetch: fetcher, sleep });
    await expect(client.generateJson(input)).resolves.toMatchObject({ value: { ok: true } });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(call => (call as unknown as [number])[0])).toEqual([2000, 4000]);
  });

  it("does not retry a server failure beyond the shared report deadline", async () => {
    const sleep = vi.fn(async () => {});
    const client = new GeminiClient({ apiKey: "secret", model: "model", timeoutMs: 60000,
      deadlineAt: Date.now() + 1500, fetch: vi.fn(async () => new Response("{}", { status: 503 })), sleep });
    await expect(client.generateJson(input)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    expect(sleep).not.toHaveBeenCalled();
  });

  it("explains an exhausted provider outage without suggesting the user's facts are wrong", async () => {
    const client = new GeminiClient({ apiKey: "secret", model: "model", timeoutMs: 1000, maxRetries: 0,
      fetch: vi.fn(async () => new Response("private upstream details", { status: 503 })) });
    await expect(client.generateJson(input)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE", retryable: true,
      message: expect.stringMatching(/temporarily unavailable.*research.*saved/i) });
  });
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
