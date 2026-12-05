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
  it.each(["March and April", "march and april"])("rejects imported months even when the semantic verifier accepts them: %s", async (months) => {
    const verifier = provider({ status: "SUPPORTED", reason: "March supports it.", supportingEvidenceIds: [] });
    const result = await new ClaimVerificationService(verifier).verify({
      report: report({ basis: "CASE_PROFILE", evidenceIds: [], profileFields: ["facts"], text: `The user reports camera damage in ${months} 2015.` }),
      caseProfile: { ...profile, facts: "CCTV recorded camera damage in March 2015." }, evidence,
    });
    expect(result.allSupported).toBe(false);
    expect(result.results[0]?.reason).toMatch(/month/i);
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it.each(["The event happened in Mar. 2015.", "The event happened in March 2015.", "The user may have footage from March 2015."])("retains supported month aliases: %s", async (text) => {
    const verifier = provider({ status: "SUPPORTED", reason: "Profile supports it.", supportingEvidenceIds: [] });
    const result = await new ClaimVerificationService(verifier).verify({ report: report({ basis: "CASE_PROFILE", evidenceIds: [], profileFields: ["facts"], text }), caseProfile: {...profile, facts:"Camera damage in March 2015."}, evidence });
    expect(result.allSupported).toBe(true);
  });

  it("allows a month expanded from a numeric profile date", async () => {
    const verifier = provider({ status: "SUPPORTED", reason: "Profile supports it.", supportingEvidenceIds: [] });
    const result = await new ClaimVerificationService(verifier).verify({ report: report({ basis: "CASE_PROFILE", evidenceIds: [], profileFields: ["facts"], text: "The event happened in March 2015." }), caseProfile: {...profile, facts:"Camera damage on 2015-03-12."}, evidence });
    expect(result.allSupported).toBe(true);
  });

  it.each([
    ["The user paid ₹20,000 in 2016.", "The user paid ₹20,000 in March 2015.", /number/i],
    ["The user paid $20,000.", "The user paid ₹20,000.", /currency/i],
    ["The company named Acme Limited issued notice.", "The company named Beta Limited issued notice.", /named person or party/i],
    ["The company named Acme Limited filed an eviction proceeding in 2024.", "Acme Limited gave notice in 2024.", /procedural event/i],
  ])("rejects invented amounts, currencies, or named parties: %s vs %s", async (text, facts, reason) => {
    const verifier = provider({ status: "SUPPORTED", reason: "The precedent supports it.", supportingEvidenceIds: [] });
    const result = await new ClaimVerificationService(verifier).verify({
      report: report({ basis: "CASE_PROFILE", evidenceIds: [], profileFields: ["facts"], text }),
      caseProfile: { ...profile, facts },
      evidence,
    });
    expect(result.allSupported).toBe(false);
    expect(result.results[0]?.reason).toMatch(reason);
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it("allows profile-supported dates, normalized amounts, and named parties", async () => {
    const verifier = provider({ status: "SUPPORTED", reason: "Profile supports it.", supportingEvidenceIds: [] });
    const result = await new ClaimVerificationService(verifier).verify({
      report: report({
        basis: "CASE_PROFILE",
        evidenceIds: [],
        profileFields: ["facts"],
        text: "The user reports that Acme Limited paid ₹20,000 on March 12, 2015.",
      }),
      caseProfile: {
        ...profile,
        facts: "Acme Limited paid Rs. 20,000 on 12/03/2015.",
      },
      evidence,
    });
    expect(result.allSupported).toBe(true);
    expect(verifier.verify).toHaveBeenCalledTimes(1);
  });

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

  it("passes section purpose to the independent verifier for prospective action review", async () => {
    const verifier = provider({ status: "SUPPORTED", reason: "Direct support.", supportingEvidenceIds: ["E1"] });
    const value = report();
    value.sections = value.sections.filter(({ key }) => key === "NEXT_STEPS");
    await new ClaimVerificationService(verifier).verify({ report: value, caseProfile: profile, evidence });
    expect(verifier.verify).toHaveBeenCalledWith(expect.objectContaining({ sectionKeys: ["NEXT_STEPS"] }));
  });

  it("provides the report's other claims and section usages for semantic repetition review", async () => {
    const value = report();
    value.claims.push({ ...value.claims[0]!, id: "claim-2", text: "Reasonable notice was required by the court." });
    value.sections.find(({ key }) => key === "PRECEDENTS")!.blocks = [{ kind: "PARAGRAPH", text: value.claims[1]!.text, claimIds: ["claim-2"] }];
    const verifier = provider({ status: "SUPPORTED", reason: "Support.", supportingEvidenceIds: ["E1"] });
    await new ClaimVerificationService(verifier).verify({ report: value, caseProfile: profile, evidence });
    expect(verifier.verify).toHaveBeenCalledWith(expect.objectContaining({
      reportOutline: expect.objectContaining({
        claims: expect.arrayContaining([expect.objectContaining({ id: "claim-2", text: "Reasonable notice was required by the court." })]),
        sections: expect.arrayContaining([expect.objectContaining({ key: "PRECEDENTS", claimIds: ["claim-2"] })]),
      }),
    }));
  });

  it("retains every batch decision and checks supporting sources against each claim's own context", async () => {
    const value = report();
    value.claims = [
      value.claims[0]!,
      { ...value.claims[0]!, id: "claim-2", evidenceIds: ["E2"] },
      { ...value.claims[0]!, id: "claim-3" },
    ];
    const batchProvider = {
      ...provider({ status: "SUPPORTED", reason: "Fallback must not run.", supportingEvidenceIds: ["E1"] }),
      verifyBatch: vi.fn().mockResolvedValue([
        { claimId: "claim-3", status: "PARTIALLY_SUPPORTED", reason: "Too broad.", supportingEvidenceIds: ["E1"] },
        { claimId: "claim-1", status: "SUPPORTED", reason: "Direct support.", supportingEvidenceIds: ["E1"] },
        { claimId: "claim-2", status: "SUPPORTED", reason: "Wrong source from another claim.", supportingEvidenceIds: ["E1"] },
      ]),
    };
    const result = await new ClaimVerificationService(batchProvider).verify({
      report: value, caseProfile: profile, evidence: [...evidence, { ...evidence[0]!, evidenceId: "E2" }],
    });
    expect(batchProvider.verify).not.toHaveBeenCalled();
    expect(batchProvider.verifyBatch).toHaveBeenCalledTimes(1);
    expect(result.allSupported).toBe(false);
    expect(result.results.map(({ claimId, status }) => ({ claimId, status }))).toEqual([
      { claimId: "claim-1", status: "SUPPORTED" },
      { claimId: "claim-2", status: "INVALID_REFERENCE" },
      { claimId: "claim-3", status: "PARTIALLY_SUPPORTED" },
    ]);
  });

  it.each([{ results: [] }, { results: [
    { claimId: "claim-1", status: "SUPPORTED", reason: "Support.", supportingEvidenceIds: ["E1"] },
    { claimId: "claim-1", status: "SUPPORTED", reason: "Duplicate.", supportingEvidenceIds: ["E1"] },
  ] }])("rejects incomplete or duplicate batch verification results", async ({ results }) => {
    const batchProvider = { ...provider({ status: "SUPPORTED", reason: "Support.", supportingEvidenceIds: ["E1"] }), verifyBatch: vi.fn().mockResolvedValue(results) };
    await expect(new ClaimVerificationService(batchProvider).verify({ report: report(), caseProfile: profile, evidence })).rejects.toMatchObject({ code: "PROVIDER_MALFORMED_RESPONSE" });
  });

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
