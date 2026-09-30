import { z } from "zod";

import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import type { ReportProvider } from "@/ai/interfaces/report-provider";
import {
  buildClaimVerificationUserPrompt,
  claimVerificationSystemPrompt,
} from "@/ai/prompts/claim-verification";
import {
  buildLegalReportSchemaRepairPrompt,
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

function addUsage(
  left: { inputTokens: number | null; outputTokens: number | null },
  right: { inputTokens: number | null; outputTokens: number | null },
) {
  return {
    inputTokens: left.inputTokens === null && right.inputTokens === null
      ? null
      : (left.inputTokens ?? 0) + (right.inputTokens ?? 0),
    outputTokens: left.outputTokens === null && right.outputTokens === null
      ? null
      : (left.outputTokens ?? 0) + (right.outputTokens ?? 0),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Gemini can preserve the requested information while drifting on provider-only
 * identifiers or grouping several claims into one display block. Canonicalize
 * only that presentation shape here. Evidence identifiers and claim source
 * fields are deliberately left untouched for the strict schema and verifier.
 */
function normalizeStructuredReportShape(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.claims) || !Array.isArray(value.sections)) {
    return value;
  }
  const rawClaims = value.claims;
  if (!rawClaims.every(isRecord)) return value;

  const validClaimId = /^claim-[a-zA-Z0-9_-]+$/;
  const reservedClaimIds = new Set(
    rawClaims.flatMap((claim) =>
      typeof claim.id === "string" && validClaimId.test(claim.id) ? [claim.id] : []),
  );
  const usedCanonicalIds = new Set<string>();
  const claimByRawId = new Map<string, { claim: Record<string, unknown>; canonicalId: string }>();
  for (const [index, claim] of rawClaims.entries()) {
    if (typeof claim.id !== "string" || claimByRawId.has(claim.id)) return value;
    let canonicalId = validClaimId.test(claim.id) ? claim.id : `claim-${index + 1}`;
    let suffix = index + 1;
    while (usedCanonicalIds.has(canonicalId) || (!validClaimId.test(claim.id) && reservedClaimIds.has(canonicalId))) {
      suffix += 1;
      canonicalId = `claim-${suffix}`;
    }
    usedCanonicalIds.add(canonicalId);
    claimByRawId.set(claim.id, { claim, canonicalId });
  }

  const usedClaimIds = new Set<string>();
  const normalizedSections = value.sections.map((section) => {
    if (!isRecord(section) || !Array.isArray(section.blocks)) return section;
    const isLimitations = section.key === "LIMITATIONS";
    const blocks = section.blocks.flatMap((block) => {
      if (!isRecord(block) || !Array.isArray(block.claimIds)) return [block];
      if (isLimitations) return [{ ...block, claimIds: [] }];
      const uniqueRawIds = [...new Set(block.claimIds)];
      if (!uniqueRawIds.every((id): id is string => typeof id === "string")) return [block];
      const references = uniqueRawIds.map((id) => claimByRawId.get(id));
      if (references.some((reference) => !reference)) return [block];
      return references.map((reference) => {
        const resolved = reference!;
        usedClaimIds.add(resolved.canonicalId);
        return {
          ...block,
          text: resolved.claim.text,
          claimIds: [resolved.canonicalId],
        };
      });
    });
    return { ...section, blocks };
  });

  const normalizedClaims = rawClaims
    .map((claim) => ({ ...claim, id: claimByRawId.get(String(claim.id))!.canonicalId }))
    .filter((claim) => usedClaimIds.has(String(claim.id)));
  return { ...value, claims: normalizedClaims, sections: normalizedSections };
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
    const firstParse = structuredLegalReportSchema.safeParse(
      normalizeStructuredReportShape(output.value),
    );
    if (!firstParse.success) {
      const repaired = await this.client.generateJson({
        system: legalReportSystemPrompt,
        user: buildLegalReportSchemaRepairPrompt(
          input,
          output.value,
          firstParse.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        ),
        responseJsonSchema: geminiStructuredReportJsonSchema,
      });
      return {
        report: validateGeminiReportResponse(normalizeStructuredReportShape(repaired.value)),
        usage: addUsage(output.usage, repaired.usage),
      };
    }
    return {
      report: firstParse.data,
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
