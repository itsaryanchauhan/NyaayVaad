import { z } from "zod";
import type { ReportQualityIssue } from "@/domain/report-quality";
import type { CaseProfileState } from "@/domain/case-profile";
import { hashIntakeProfile } from "@/domain/intake-review";

const unsafeGeneratedText = /https?:\/\/|<\/?[a-z][^>]*>/i;

const generatedText = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .refine((value) => !unsafeGeneratedText.test(value), {
      message: "Generated report text cannot contain URLs or HTML",
    });

export const profileFieldSchema = z.enum([
  "issue",
  "jurisdiction",
  "facts",
  "desiredOutcome",
]);

export const reportClaimBasisSchema = z.enum([
  "CASE_PROFILE",
  "LEGAL_AUTHORITY",
  "SYNTHESIS",
]);

export const reportSectionKeySchema = z.enum([
  "CASE_OVERVIEW",
  "FACTS",
  "LEGAL_ISSUES",
  "APPLICABLE_LAW",
  "PRECEDENTS",
  "ANALYSIS",
  "NEXT_STEPS",
  "LIMITATIONS",
]);

export const reportBlockKindSchema = z.enum(["PARAGRAPH", "BULLET"]);
export const evidenceKeySchema = z.string().regex(/^E[1-9]\d*$/);
export const reportClaimIdSchema = z.string().regex(/^claim-[a-zA-Z0-9_-]+$/);

export const generatedReportClaimSchema = z
  .object({
    id: reportClaimIdSchema,
    basis: reportClaimBasisSchema,
    text: generatedText(2_000),
    critical: z.boolean(),
    evidenceIds: z.array(evidenceKeySchema).max(6),
    profileFields: z.array(profileFieldSchema).max(4),
    quote: z
      .object({
        text: generatedText(400),
        evidenceId: evidenceKeySchema,
      })
      .strict()
      .nullable(),
  })
  .strict()
  .superRefine((claim, context) => {
    if (new Set(claim.evidenceIds).size !== claim.evidenceIds.length) {
      context.addIssue({ code: "custom", path: ["evidenceIds"], message: "Evidence ids must be unique" });
    }
    if (new Set(claim.profileFields).size !== claim.profileFields.length) {
      context.addIssue({ code: "custom", path: ["profileFields"], message: "Profile fields must be unique" });
    }
    if (claim.basis === "CASE_PROFILE") {
      if (claim.profileFields.length === 0) {
        context.addIssue({ code: "custom", path: ["profileFields"], message: "Case-profile claims require a source field" });
      }
      if (claim.evidenceIds.length > 0) {
        context.addIssue({ code: "custom", path: ["evidenceIds"], message: "Case-profile claims cannot cite legal evidence" });
      }
    } else if (claim.evidenceIds.length === 0) {
      context.addIssue({ code: "custom", path: ["evidenceIds"], message: "Legal and synthesis claims require evidence" });
    }
    if (claim.quote && !claim.evidenceIds.includes(claim.quote.evidenceId)) {
      context.addIssue({ code: "custom", path: ["quote", "evidenceId"], message: "A quote must use evidence cited by its claim" });
    }
  });

export const reportContentBlockSchema = z
  .object({
    kind: reportBlockKindSchema,
    text: generatedText(4_000),
    claimIds: z.array(reportClaimIdSchema).max(12),
  })
  .strict()
  .superRefine((block, context) => {
    if (new Set(block.claimIds).size !== block.claimIds.length) {
      context.addIssue({ code: "custom", path: ["claimIds"], message: "Claim references must be unique" });
    }
  });

export const reportSectionSchema = z
  .object({
    key: reportSectionKeySchema,
    heading: generatedText(120),
    blocks: z.array(reportContentBlockSchema).min(1).max(20),
  })
  .strict();

const requiredSectionKeys = reportSectionKeySchema.options;

export const structuredLegalReportSchema = z
  .object({
    title: generatedText(180),
    claims: z.array(generatedReportClaimSchema).min(1).max(80),
    sections: z.array(reportSectionSchema).length(requiredSectionKeys.length),
    limitations: z.array(generatedText(800)).min(1).max(12),
  })
  .strict()
  .superRefine((report, context) => {
    const claimIds = report.claims.map(({ id }) => id);
    if (new Set(claimIds).size !== claimIds.length) {
      context.addIssue({ code: "custom", path: ["claims"], message: "Claim ids must be unique" });
    }

    const sectionKeys = report.sections.map(({ key }) => key);
    if (
      new Set(sectionKeys).size !== requiredSectionKeys.length ||
      requiredSectionKeys.some((key) => !sectionKeys.includes(key))
    ) {
      context.addIssue({ code: "custom", path: ["sections"], message: "Every required section must appear exactly once" });
    }

    const knownClaims = new Set(claimIds);
    const claimById = new Map(report.claims.map((claim) => [claim.id, claim]));
    const usedClaims = new Set<string>();
    report.sections.forEach((section, sectionIndex) => {
      section.blocks.forEach((block, blockIndex) => {
        if (section.key !== "LIMITATIONS" && block.claimIds.length === 0) {
          context.addIssue({
            code: "custom",
            path: ["sections", sectionIndex, "blocks", blockIndex, "claimIds"],
            message: "Substantive report blocks require claims",
          });
        }
        if (section.key !== "LIMITATIONS" && block.claimIds.length !== 1) {
          context.addIssue({
            code: "custom",
            path: ["sections", sectionIndex, "blocks", blockIndex, "claimIds"],
            message: "Every substantive block must map to exactly one independently verified claim",
          });
        }
        if (
          block.claimIds.length === 1 &&
          claimById.get(block.claimIds[0]!)?.text !== block.text
        ) {
          context.addIssue({
            code: "custom",
            path: ["sections", sectionIndex, "blocks", blockIndex, "text"],
            message: "Displayed substantive text must exactly match its verified claim",
          });
        }
        for (const claimId of block.claimIds) {
          if (!knownClaims.has(claimId)) {
            context.addIssue({
              code: "custom",
              path: ["sections", sectionIndex, "blocks", blockIndex, "claimIds"],
              message: `Unknown claim reference: ${claimId}`,
            });
          }
          usedClaims.add(claimId);
        }
      });
    });
    if (claimIds.some((claimId) => !usedClaims.has(claimId))) {
      context.addIssue({ code: "custom", path: ["claims"], message: "Every claim must be used by report content" });
    }
  });

export type StructuredLegalReport = z.infer<typeof structuredLegalReportSchema>;
export type GeneratedReportClaim = z.infer<typeof generatedReportClaimSchema>;
export type ProfileField = z.infer<typeof profileFieldSchema>;

export const claimVerificationOutputSchema = z
  .object({
    status: z.enum(["SUPPORTED", "PARTIALLY_SUPPORTED", "UNSUPPORTED"]),
    reason: z.string().trim().min(1).max(800),
    supportingEvidenceIds: z.array(evidenceKeySchema).max(6),
  })
  .strict()
  .superRefine((result, context) => {
    if (new Set(result.supportingEvidenceIds).size !== result.supportingEvidenceIds.length) {
      context.addIssue({ code: "custom", path: ["supportingEvidenceIds"], message: "Supporting evidence ids must be unique" });
    }
  });

export type ClaimVerificationOutput = z.infer<typeof claimVerificationOutputSchema>;
export type ClaimVerificationStatus = ClaimVerificationOutput["status"] | "INVALID_REFERENCE";

export interface PreparedReportEvidence {
  evidenceId: string;
  researchEvidenceId: string;
  chunkId: string;
  documentId: string;
  provider: string;
  providerDocumentId: string;
  title: string;
  court: string | null;
  date: string | null;
  citation: string | null;
  sourceUrl: string;
  content: string;
  relevanceScore: number;
  statutes: string[];
}

export interface ReportGenerationInput {
  caseProfile: Record<ProfileField, string | null>;
  caseProfileHash: string;
  researchResultId: string;
  researchSummary: { keywords: string[]; statutes: string[] };
  evidence: PreparedReportEvidence[];
  repair?: {
    rejectedClaims: Array<{ id: string; status: ClaimVerificationStatus; reason: string }>;
    originalReport: StructuredLegalReport;
    qualityIssues?: ReportQualityIssue[];
  };
}

export interface ProviderUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface ReportGenerationOutput {
  report: StructuredLegalReport;
  usage: ProviderUsage;
}

export interface ReportVerificationOutline {
  claims: Array<Pick<GeneratedReportClaim, "id" | "basis" | "text">>;
  sections: Array<{ key: z.infer<typeof reportSectionKeySchema>; claimIds: string[] }>;
}

export interface ClaimVerificationInput {
  reportOutline?: ReportVerificationOutline;
  sectionKeys?: Array<z.infer<typeof reportSectionKeySchema>>;
  claim: GeneratedReportClaim;
  profileSources: Array<{ field: ProfileField; value: string }>;
  evidence: PreparedReportEvidence[];
}

export function hashCaseProfile(profile: Pick<
  CaseProfileState,
  "issue" | "jurisdiction" | "facts" | "desiredOutcome"
>): string {
  return hashIntakeProfile(profile);
}
