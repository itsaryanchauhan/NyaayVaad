import { z } from "zod";

import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import type { ReportProvider } from "@/ai/interfaces/report-provider";
import {
  buildClaimVerificationUserPrompt,
  claimVerificationSystemPrompt,
} from "@/ai/prompts/claim-verification";
import {
  buildLegalReportUserPrompt,
  legalReportSystemPrompt,
} from "@/ai/prompts/legal-report";
import { GeminiClient, type GeminiProviderConfig } from "@/ai/providers/gemini-client";
import {
  claimVerificationOutputSchema,
  structuredLegalReportSchema,
} from "@/domain/report";
import { AppError } from "@/domain/errors";
import { geminiStructuredReportJsonSchema } from "@/ai/providers/gemini-report-schema";

function providerSchema<T extends z.ZodType>(schema: T) {
  const converted = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  delete converted.$schema;
  return converted;
}

function parseProviderOutput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(
      "PROVIDER_MALFORMED_RESPONSE",
      "The report provider returned an invalid response.",
      502,
      true,
      { cause: result.error },
    );
  }
  return result.data;
}

export function validateGeminiReportResponse(value: unknown) {
  return parseProviderOutput(structuredLegalReportSchema, value);
}

export class GeminiReportProvider implements ReportProvider {
  readonly provider = "gemini";
  readonly model: string;
  private readonly client: GeminiClient;

  constructor(config: GeminiProviderConfig) {
    this.model = config.model;
    this.client = new GeminiClient(config);
  }

  async generateReport(input: Parameters<ReportProvider["generateReport"]>[0]) {
    const output = await this.client.generateJson({
      system: legalReportSystemPrompt,
      user: buildLegalReportUserPrompt(input),
      responseJsonSchema: geminiStructuredReportJsonSchema,
    });
    return {
      report: validateGeminiReportResponse(output.value),
      usage: output.usage,
    };
  }
}

export class GeminiClaimVerificationProvider implements ClaimVerificationProvider {
  readonly provider = "gemini";
  readonly model: string;
  private readonly client: GeminiClient;

  constructor(config: GeminiProviderConfig) {
    this.model = config.model;
    this.client = new GeminiClient(config);
  }

  async verify(input: Parameters<ClaimVerificationProvider["verify"]>[0]) {
    const output = await this.client.generateJson({
      system: claimVerificationSystemPrompt,
      user: buildClaimVerificationUserPrompt(input),
      responseJsonSchema: providerSchema(claimVerificationOutputSchema),
    });
    return parseProviderOutput(claimVerificationOutputSchema, output.value);
  }
}
