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

export class GroqClient {
  private readonly fetcher: typeof fetch;

  constructor(private readonly config: GroqProviderConfig) {
    this.fetcher = config.fetch ?? fetch;
  }

  get model() {
    return this.config.model;
  }

  async complete(messages: GroqMessage[], structured = false): Promise<string> {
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
          ...(structured ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new AppError(
        "PROVIDER_FAILURE",
        "The AI service is temporarily unavailable.",
        503,
        true,
        { cause: error },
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
      throw new AppError("PROVIDER_FAILURE", "The AI response was invalid.", 502, true);
    }

    try {
      const parsed = responseSchema.parse(JSON.parse(text));
      return parsed.choices[0]!.message.content;
    } catch (error) {
      throw new AppError(
        "PROVIDER_FAILURE",
        "The AI response was invalid.",
        502,
        true,
        { cause: error },
      );
    }
  }
}
