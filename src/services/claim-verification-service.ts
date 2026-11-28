import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import { AppError } from "@/domain/errors";
import type {
  ClaimVerificationInput,
  ClaimVerificationOutput,
  ClaimVerificationStatus,
  PreparedReportEvidence,
  ProfileField,
  StructuredLegalReport,
} from "@/domain/report";
import type { VerifiedReportClaim } from "@/repositories/contracts";

interface VerificationRequest {
  report: StructuredLegalReport;
  caseProfile: Record<ProfileField, string | null>;
  evidence: PreparedReportEvidence[];
}

export interface ReportVerificationPass {
  allSupported: boolean;
  results: VerifiedReportClaim[];
}

function normalizedQuoteText(value: string) {
  return value.replace(/\r\n?/g, "\n");
}

function rejected(
  claimId: string,
  status: ClaimVerificationStatus,
  reason: string,
): VerifiedReportClaim {
  return { claimId, status, reason, supportingEvidenceIds: [] };
}

export class ClaimVerificationService {
  constructor(private readonly provider: ClaimVerificationProvider) {}

  async verify(input: VerificationRequest): Promise<ReportVerificationPass> {
    const evidenceById = new Map(input.evidence.map((item) => [item.evidenceId, item]));
    const results: VerifiedReportClaim[] = [];
    const pending: ClaimVerificationInput[] = [];
    const reportOutline = {
      claims: input.report.claims.map(({ id, basis, text }) => ({ id, basis, text })),
      sections: input.report.sections.map(({ key, blocks }) => ({ key, claimIds: blocks.flatMap(({ claimIds }) => claimIds) })),
    };

    for (const claim of input.report.claims) {
      const claimEvidence = claim.evidenceIds.map((id) => evidenceById.get(id));
      if (claimEvidence.some((item) => item === undefined)) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "The claim references evidence outside its generation context."));
        continue;
      }

      const profileSources = claim.profileFields.flatMap((field) => {
        const value = input.caseProfile[field];
        return value ? [{ field, value }] : [];
      });
      if (profileSources.length !== claim.profileFields.length) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "The claim references an unavailable case-profile field."));
        continue;
      }

      if (claim.quote) {
        const source = evidenceById.get(claim.quote.evidenceId);
        if (
          !source ||
          !normalizedQuoteText(source.content).includes(normalizedQuoteText(claim.quote.text))
        ) {
          results.push(rejected(claim.id, "UNSUPPORTED", "The quoted text is not an exact substring of the cited evidence."));
          continue;
        }
      }

      pending.push({
        claim,
        reportOutline,
        sectionKeys: input.report.sections
          .filter((section) => section.blocks.some((block) => block.claimIds.includes(claim.id)))
          .map(({ key }) => key),
        profileSources,
        evidence: claimEvidence.filter((item): item is PreparedReportEvidence => item !== undefined),
      });
    }

    let semanticResults: Array<ClaimVerificationOutput & { claimId: string }>;
    if (pending.length === 0) {
      semanticResults = [];
    } else if (this.provider.verifyBatch) {
      semanticResults = await this.provider.verifyBatch(pending);
    } else {
      semanticResults = [];
      for (const request of pending) {
        semanticResults.push({ ...await this.provider.verify(request), claimId: request.claim.id });
      }
    }
    const requestedIds = new Set(pending.map(({ claim }) => claim.id));
    if (semanticResults.length !== pending.length ||
        new Set(semanticResults.map(({ claimId }) => claimId)).size !== pending.length ||
        semanticResults.some(({ claimId }) => !requestedIds.has(claimId))) {
      throw new AppError("PROVIDER_MALFORMED_RESPONSE", "The verifier did not return exactly one decision per requested claim.", 502, true);
    }
    const semanticById = new Map(semanticResults.map((result) => [result.claimId, result]));
    for (const { claim } of pending) {
      const semantic = semanticById.get(claim.id)!;
      const allowedIds = new Set(claim.evidenceIds);
      if (semantic.supportingEvidenceIds.some((id) => !allowedIds.has(id))) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "The verifier returned an evidence id outside the claim context."));
        continue;
      }
      if (
        semantic.status === "SUPPORTED" &&
        claim.basis !== "CASE_PROFILE" &&
        semantic.supportingEvidenceIds.length === 0
      ) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "A supported legal claim must retain at least one supporting source."));
        continue;
      }
      results.push({
        claimId: claim.id,
        status: semantic.status,
        reason: semantic.reason,
        supportingEvidenceIds: semantic.supportingEvidenceIds,
      });
    }

    const order = new Map(input.report.claims.map(({ id }, index) => [id, index]));
    results.sort((left, right) => order.get(left.claimId)! - order.get(right.claimId)!);
    return {
      allSupported: results.length === input.report.claims.length && results.every(({ status }) => status === "SUPPORTED"),
      results,
    };
  }
}
