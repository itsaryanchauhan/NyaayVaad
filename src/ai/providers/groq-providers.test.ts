import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { GroqChatProvider } from "@/ai/providers/groq-chat-provider";
import { GroqStructuredProvider } from "@/ai/providers/groq-structured-provider";

function response(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Groq providers", () => {
  it("returns provider metadata with a generated chat reply", async () => {
    const fetcher = vi.fn(async (...args: Parameters<typeof fetch>) => {
      void args;
      return response(200, {
        choices: [{ message: { content: "Which city or state is this connected to?" } }],
      });
    });
    const provider = new GroqChatProvider({
      apiKey: "test-key",
      model: "chat-model",
      fetch: fetcher,
    });

    await expect(
      provider.generate({
        system: "Ask for missing intake details.",
        messages: [{ role: "user", content: "My employer stopped paying me." }],
        maxOutputTokens: 300,
      }),
    ).resolves.toEqual({
      content: "Which city or state is this connected to?",
      provider: "groq",
      model: "chat-model",
    });
    const request = JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(request.max_tokens).toBe(300);
  });

  it("omits max_tokens when no provider-neutral output limit is supplied", async () => {
    const fetcher = vi.fn(async (...args: Parameters<typeof fetch>) => {
      void args;
      return response(200, { choices: [{ message: { content: "Reply" } }] });
    });
    const provider = new GroqChatProvider({ apiKey: "key", model: "model", fetch: fetcher });

    await provider.generate({ system: "system", messages: [] });

    const request = JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(request).not.toHaveProperty("max_tokens");
  });

  it.each([0, -1, 1.5, 1_025])("rejects invalid max output token limit %s", async (maxOutputTokens) => {
    const fetcher = vi.fn();
    const provider = new GroqChatProvider({ apiKey: "key", model: "model", fetch: fetcher });

    await expect(provider.generate({ system: "system", messages: [], maxOutputTokens }))
      .rejects.toMatchObject({ code: "INVALID_INPUT", status: 400 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("maps a 429 response to a retryable domain error", async () => {
    const provider = new GroqChatProvider({
      apiKey: "test-key",
      model: "chat-model",
      fetch: async () => response(429, { error: { message: "rate limited" } }),
    });

    await expect(
      provider.generate({ system: "system", messages: [] }),
    ).rejects.toMatchObject({
      code: "PROVIDER_RATE_LIMITED",
      status: 429,
      retryable: true,
    });
  });

  it("maps timeout, configuration, unavailable, and generic HTTP failures safely", async () => {
    const cases = [
      {
        fetch: async () => { throw new DOMException("timed out", "TimeoutError"); },
        expected: { code: "PROVIDER_TIMEOUT", status: 504, retryable: true },
      },
      {
        fetch: async () => response(401, { error: { message: "secret provider body" } }),
        expected: { code: "PROVIDER_CONFIGURATION", status: 503, retryable: false },
      },
      {
        fetch: async () => response(503, { error: { message: "secret provider body" } }),
        expected: { code: "PROVIDER_UNAVAILABLE", status: 503, retryable: true },
      },
      {
        fetch: async () => response(400, { error: { message: "secret provider body" } }),
        expected: { code: "PROVIDER_FAILURE", status: 502, retryable: false },
      },
    ];

    for (const scenario of cases) {
      const provider = new GroqChatProvider({
        apiKey: "test-key",
        model: "chat-model",
        fetch: scenario.fetch,
      });
      await expect(provider.generate({ system: "system", messages: [] }))
        .rejects.toMatchObject(scenario.expected);
    }
  });

  it("constrains structured responses with the supplied strict JSON schema", async () => {
    const fetcher = vi.fn(async (...args: Parameters<typeof fetch>) => {
      void args;
      return response(200, {
        choices: [{ message: { content: '{"issue":"Dismissal"}' } }],
      });
    });
    const provider = new GroqStructuredProvider({
      apiKey: "test-key",
      model: "structured-model",
      fetch: fetcher,
    });

    await provider.generateStructured({
      system: "Return structured data.",
      prompt: "Extract the issue.",
      schemaName: "profile",
      schema: z.object({ issue: z.string() }).strict(),
    });

    const request = JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(request.response_format).toEqual({
      type: "json_schema",
      json_schema: {
        name: "profile",
        strict: true,
        schema: {
          $schema: "https://json-schema.org/draft/2020-12/schema",
          additionalProperties: false,
          properties: { issue: { type: "string" } },
          required: ["issue"],
          type: "object",
        },
      },
    });
    expect(request.temperature).toBe(0);
  });

  it("rejects malformed structured JSON", async () => {
    const provider = new GroqStructuredProvider({
      apiKey: "test-key",
      model: "structured-model",
      fetch: async () =>
        response(200, { choices: [{ message: { content: "not-json" } }] }),
    });

    await expect(
      provider.generateStructured({
        system: "Return structured data.",
        prompt: "Extract the issue.",
        schemaName: "profile",
        schema: z.object({ issue: z.string() }).strict(),
      }),
    ).rejects.toMatchObject({ code: "PROVIDER_MALFORMED_RESPONSE" });
  });

  it("rejects JSON that violates the supplied Zod schema", async () => {
    const provider = new GroqStructuredProvider({
      apiKey: "test-key",
      model: "structured-model",
      fetch: async () =>
        response(200, { choices: [{ message: { content: '{"issue":42}' } }] }),
    });

    await expect(
      provider.generateStructured({
        system: "Return structured data.",
        prompt: "Extract the issue.",
        schemaName: "profile",
        schema: z.object({ issue: z.string() }).strict(),
      }),
    ).rejects.toMatchObject({ code: "PROVIDER_MALFORMED_RESPONSE" });
  });
});
