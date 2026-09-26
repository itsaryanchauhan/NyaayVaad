import { describe, expect, it } from "vitest";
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
    const provider = new GroqChatProvider({
      apiKey: "test-key",
      model: "chat-model",
      fetch: async () =>
        response(200, {
          choices: [{ message: { content: "Which city or state is this connected to?" } }],
        }),
    });

    await expect(
      provider.generate({
        system: "Ask for missing intake details.",
        messages: [{ role: "user", content: "My employer stopped paying me." }],
      }),
    ).resolves.toEqual({
      content: "Which city or state is this connected to?",
      provider: "groq",
      model: "chat-model",
    });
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
    ).rejects.toMatchObject({ code: "PROVIDER_FAILURE" });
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
    ).rejects.toMatchObject({ code: "PROVIDER_FAILURE" });
  });
});
