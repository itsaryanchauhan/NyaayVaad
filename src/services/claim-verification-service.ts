import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import type {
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

      const semantic = await this.provider.verify({
        claim,
        profileSources,
        evidence: claimEvidence.filter((item): item is PreparedReportEvidence => item !== undefined),
      });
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

    return {
      allSupported: results.length === input.report.claims.length && results.every(({ status }) => status === "SUPPORTED"),
      results,
    };
  }
}
