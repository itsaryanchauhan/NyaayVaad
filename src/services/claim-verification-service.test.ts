import { describe, expect, it, vi } from "vitest";

import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import type {
  PreparedReportEvidence,
  StructuredLegalReport,
} from "@/domain/report";
import { ClaimVerificationService } from "@/services/claim-verification-service";

const evidence: PreparedReportEvidence[] = [
  {
    evidenceId: "E1",
    researchEvidenceId: "research-evidence-1",
    chunkId: "chunk-1",
    documentId: "document-1",
    provider: "INDIAN_KANOON",
    providerDocumentId: "101",
    title: "A v B",
    court: "Supreme Court of India",
    date: "2023-01-01",
    citation: "2023 SYNTHETIC 1",
    sourceUrl: "https://indiankanoon.org/doc/101/",
    content: "The court required reasonable notice before termination.",
    relevanceScore: 0.9,
    statutes: [],
  },
];

function report(overrides: Partial<StructuredLegalReport["claims"][number]> = {}): StructuredLegalReport {
  const claim = {
    id: "claim-1",
    basis: "LEGAL_AUTHORITY" as const,
    text: "The court required reasonable notice.",
    critical: true,
    evidenceIds: ["E1"],
    profileFields: [],
    quote: null,
    ...overrides,
  };
  const keys = [
    "CASE_OVERVIEW", "FACTS", "LEGAL_ISSUES", "APPLICABLE_LAW",
    "PRECEDENTS", "ANALYSIS", "NEXT_STEPS", "LIMITATIONS",
  ] as const;
  return {
    title: "Report",
    claims: [claim],
    sections: keys.map((key) => ({
      key,
      heading: key,
      blocks: [{
        kind: key === "LIMITATIONS" ? "BULLET" : "PARAGRAPH",
        text: key === "LIMITATIONS" ? "Limited evidence." : claim.text,
        claimIds: key === "LIMITATIONS" ? [] : [claim.id],
      }],
    })),
    limitations: ["Limited evidence."],
  };
}

function provider(result: {
  status: "SUPPORTED" | "PARTIALLY_SUPPORTED" | "UNSUPPORTED";
  reason: string;
  supportingEvidenceIds: string[];
}) {
  return {
    provider: "fake-verifier",
    model: "fake-model",
    verify: vi.fn().mockResolvedValue(result),
  } satisfies ClaimVerificationProvider;
}

const profile = {
  issue: "Termination dispute",
  jurisdiction: "Delhi",
  facts: "Notice was received.",
  desiredOutcome: "Compensation",
};

describe("ClaimVerificationService", () => {
  it("accepts a semantically supported claim with an allowed source", async () => {
    const verifier = provider({
      status: "SUPPORTED",
      reason: "E1 directly supports the complete claim.",
      supportingEvidenceIds: ["E1"],
    });
    const result = await new ClaimVerificationService(verifier).verify({
      report: report(),
      caseProfile: profile,
      evidence,
    });
    expect(result.allSupported).toBe(true);
    expect(result.results).toEqual([{
      claimId: "claim-1",
      status: "SUPPORTED",
      reason: "E1 directly supports the complete claim.",
      supportingEvidenceIds: ["E1"],
    }]);
  });

  it.each(["PARTIALLY_SUPPORTED", "UNSUPPORTED"] as const)(
    "preserves a %s adversarial decision for repair",
    async (status) => {
      const result = await new ClaimVerificationService(provider({
        status,
        reason: "The proposition is too broad.",
        supportingEvidenceIds: status === "PARTIALLY_SUPPORTED" ? ["E1"] : [],
      })).verify({ report: report(), caseProfile: profile, evidence });
      expect(result.allSupported).toBe(false);
      expect(result.results[0]?.status).toBe(status);
    },
  );

  it("rejects invented or out-of-context evidence before semantic verification", async () => {
    const verifier = provider({
      status: "SUPPORTED",
      reason: "Should not be called.",
      supportingEvidenceIds: ["E2"],
    });
    const result = await new ClaimVerificationService(verifier).verify({
      report: report({ evidenceIds: ["E2"] }),
      caseProfile: profile,
      evidence,
    });
    expect(result.results[0]?.status).toBe("INVALID_REFERENCE");
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it("rejects evidence ids invented by the verifier", async () => {
    const result = await new ClaimVerificationService(provider({
      status: "SUPPORTED",
      reason: "Invented source.",
      supportingEvidenceIds: ["E2"],
    })).verify({ report: report(), caseProfile: profile, evidence });
    expect(result.results[0]?.status).toBe("INVALID_REFERENCE");
    expect(result.allSupported).toBe(false);
  });

  it("requires exact quote text in the cited persisted chunk", async () => {
    const verifier = provider({
      status: "SUPPORTED",
      reason: "Should only run for exact text.",
      supportingEvidenceIds: ["E1"],
    });
    const mismatch = await new ClaimVerificationService(verifier).verify({
      report: report({ quote: { text: "reasonable written notice", evidenceId: "E1" } }),
      caseProfile: profile,
      evidence,
    });
    expect(mismatch.results[0]?.status).toBe("UNSUPPORTED");
    expect(verifier.verify).not.toHaveBeenCalled();

    const exact = await new ClaimVerificationService(verifier).verify({
      report: report({ quote: { text: "reasonable notice", evidenceId: "E1" } }),
      caseProfile: profile,
      evidence,
    });
    expect(exact.results[0]?.status).toBe("SUPPORTED");
  });

  it("verifies profile claims only against the named profile fields", async () => {
    const verifier = provider({
      status: "SUPPORTED",
      reason: "The issue field supports the statement.",
      supportingEvidenceIds: [],
    });
    const result = await new ClaimVerificationService(verifier).verify({
      report: report({
        basis: "CASE_PROFILE",
        evidenceIds: [],
        profileFields: ["issue"],
      }),
      caseProfile: profile,
      evidence,
    });
    expect(result.allSupported).toBe(true);
    expect(verifier.verify).toHaveBeenCalledWith(expect.objectContaining({
      profileSources: [{ field: "issue", value: "Termination dispute" }],
      evidence: [],
    }));
  });
});
