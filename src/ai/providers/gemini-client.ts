import { z } from "zod";

import { AppError } from "@/domain/errors";
import type { ProviderUsage } from "@/domain/report";

const MAX_RESPONSE_CHARACTERS = 250_000;

const responseSchema = z
  .object({
    candidates: z
      .array(
        z.object({
          content: z.object({
            parts: z.array(z.object({ text: z.string() }).passthrough()).min(1),
          }).passthrough(),
        }).passthrough(),
      )
      .min(1),
    usageMetadata: z
      .object({
        promptTokenCount: z.number().int().nonnegative().optional(),
        candidatesTokenCount: z.number().int().nonnegative().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export interface GeminiProviderConfig {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries?: number;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
}

export class GeminiClient {
  private readonly fetcher: typeof fetch;
  private readonly sleeper: (milliseconds: number) => Promise<void>;

  constructor(private readonly config: GeminiProviderConfig) {
    this.fetcher = config.fetch ?? fetch;
    this.sleeper = config.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  }

  async generateJson(input: {
    system: string;
    user: string;
    responseJsonSchema: object;
  }): Promise<{ value: unknown; usage: ProviderUsage }> {
    const maxRetries = this.config.maxRetries ?? 1;
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await this.fetcher(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.config.model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": this.config.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: input.system }] },
              contents: [{ role: "user", parts: [{ text: input.user }] }],
              generationConfig: {
                temperature: 0,
                responseMimeType: "application/json",
                responseJsonSchema: input.responseJsonSchema,
              },
            }),
            signal: AbortSignal.timeout(this.config.timeoutMs),
          },
        );
      } catch (error) {
        const timedOut = error instanceof DOMException && error.name === "TimeoutError";
        if (!timedOut && attempt < maxRetries) {
          await this.sleeper(250 * 2 ** attempt);
          continue;
        }
        throw new AppError(
          timedOut ? "PROVIDER_TIMEOUT" : "PROVIDER_FAILURE",
          timedOut
            ? "The report provider timed out."
            : "The report provider is temporarily unavailable.",
          503,
          true,
          { cause: error },
        );
      }

      if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
        await this.sleeper(250 * 2 ** attempt);
        continue;
      }
      if (response.status === 429) {
        throw new AppError("PROVIDER_RATE_LIMITED", "The report provider is busy. Please retry later.", 429, true);
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError("PROVIDER_AUTHENTICATION", "The report provider is not configured correctly.", 503, false);
      }
      if (response.status === 400) {
        throw new AppError(
          "PROVIDER_MALFORMED_REQUEST",
          "The report provider rejected the structured request.",
          502,
          false,
        );
      }
      if (!response.ok) {
        throw new AppError(
          response.status >= 500 ? "PROVIDER_UNAVAILABLE" : "PROVIDER_FAILURE",
          "The report provider could not complete the request.",
          502,
          response.status >= 500,
        );
      }

      const text = await response.text();
      if (text.length > MAX_RESPONSE_CHARACTERS) {
        throw new AppError("PROVIDER_MALFORMED_RESPONSE", "The report provider returned an invalid response.", 502, true);
      }
      try {
        const envelope = responseSchema.parse(JSON.parse(text));
        const generatedText = envelope.candidates[0]!.content.parts
          .map((part) => part.text)
          .join("");
        return {
          value: JSON.parse(generatedText) as unknown,
          usage: {
            inputTokens: envelope.usageMetadata?.promptTokenCount ?? null,
            outputTokens: envelope.usageMetadata?.candidatesTokenCount ?? null,
          },
        };
      } catch (error) {
        throw new AppError(
          "PROVIDER_MALFORMED_RESPONSE",
          "The report provider returned an invalid response.",
          502,
          true,
          { cause: error },
        );
      }
    }
  }
}
