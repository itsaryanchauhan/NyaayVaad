import type { StructuredInput, StructuredProvider } from "@/ai/interfaces/structured-provider";
import { GroqClient, type GroqProviderConfig } from "@/ai/providers/groq-client";
import { AppError } from "@/domain/errors";
import { z } from "zod";

export class GroqStructuredProvider implements StructuredProvider {
  private readonly client: GroqClient;

  constructor(config: GroqProviderConfig) {
    this.client = new GroqClient(config);
  }

  async generateStructured<T>(input: StructuredInput<T>): Promise<T> {
    const content = await this.client.complete(
      [
        { role: "system", content: input.system },
        { role: "user", content: input.prompt },
      ],
      {
        structured: true,
        structuredOutput: {
          name: safeSchemaName(input.schemaName),
          schema: z.toJSONSchema(input.schema) as Record<string, unknown>,
        },
      },
    );

    try {
      return input.schema.parse(JSON.parse(content));
    } catch (error) {
      throw new AppError(
        "PROVIDER_MALFORMED_RESPONSE",
        `The AI returned an invalid ${input.schemaName} response.`,
        502,
        true,
        { cause: error },
      );
    }
  }
}

function safeSchemaName(value: string) {
  const normalized = value.trim().replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return normalized || "structured_response";
}
