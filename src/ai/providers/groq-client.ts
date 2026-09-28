import { z } from "zod";

import { AppError } from "@/domain/errors";

const responseSchema = z.object({
  choices: z.array(
    z.object({
      message: z.object({ content: z.string().min(1).max(40_000) }),
    }),
  ).min(1),
});

export interface GroqProviderConfig {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}

export interface GroqMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GroqCompleteOptions {
  structured?: boolean;
  structuredOutput?: {
    name: string;
    schema: Record<string, unknown>;
  };
  maxOutputTokens?: number;
}

const MAX_OUTPUT_TOKENS = 1_024;

export class GroqClient {
  private readonly fetcher: typeof fetch;

  constructor(private readonly config: GroqProviderConfig) {
    this.fetcher = config.fetch ?? fetch;
  }

  get model() {
    return this.config.model;
  }

  async complete(
    messages: GroqMessage[],
    options: GroqCompleteOptions = {},
  ): Promise<string> {
    const structured = options.structured ?? false;
    const structuredOutput = options.structuredOutput;
    if (
      options.maxOutputTokens !== undefined &&
      (!Number.isInteger(options.maxOutputTokens) ||
        options.maxOutputTokens < 1 ||
        options.maxOutputTokens > MAX_OUTPUT_TOKENS)
    ) {
      throw new AppError("INVALID_INPUT", "The AI output limit is invalid.", 400);
    }
    let response: Response;
    try {
      response = await this.fetcher("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.config.model,
          messages,
          temperature: structured ? 0 : 0.35,
          ...(structuredOutput
            ? {
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name: structuredOutput.name,
                    strict: true,
                    schema: structuredOutput.schema,
                  },
                },
              }
            : structured ? { response_format: { type: "json_object" } } : {}),
          ...(options.maxOutputTokens !== undefined
            ? { max_tokens: options.maxOutputTokens }
            : {}),
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new AppError(
          "PROVIDER_TIMEOUT",
          "The AI service timed out. Please retry.",
          504,
          true,
        );
      }
      throw new AppError(
        "PROVIDER_UNAVAILABLE",
        "The AI service is temporarily unavailable.",
        503,
        true,
      );
    }

    if (response.status === 429) {
      throw new AppError(
        "PROVIDER_RATE_LIMITED",
        "The AI service is busy. Please retry shortly.",
        429,
        true,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        "PROVIDER_CONFIGURATION",
        "The AI service is not configured correctly.",
        503,
        false,
      );
    }
    if (response.status >= 500) {
      throw new AppError(
        "PROVIDER_UNAVAILABLE",
        "The AI service is temporarily unavailable.",
        503,
        true,
      );
    }
    if (!response.ok) {
      throw new AppError(
        "PROVIDER_FAILURE",
        "The AI service could not complete this request.",
        502,
        response.status >= 500,
      );
    }

    const text = await response.text();
    if (text.length > 100_000) {
      throw new AppError(
        "PROVIDER_MALFORMED_RESPONSE",
        "The AI response was invalid.",
        502,
        true,
      );
    }

    try {
      const parsed = responseSchema.parse(JSON.parse(text));
      return parsed.choices[0]!.message.content;
    } catch (error) {
      throw new AppError(
        "PROVIDER_MALFORMED_RESPONSE",
        "The AI response was invalid.",
        502,
        true,
        { cause: error },
      );
    }
  }
}

function isTimeoutError(error: unknown) {
  if (typeof error !== "object" || error === null || !("name" in error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError";
}
