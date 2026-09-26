import { describe, expect, it } from "vitest";

import type { LegalReportView } from "@/repositories/contracts";
import { buildCitationPresentation } from "@/services/citation-service";

function view(): LegalReportView {
  const now = new Date("2026-09-26T00:00:00.000Z");
  return {
    id: "report-1",
    caseId: "case-1",
    caseTitle: "Synthetic tenancy matter",
    version: 1,
    isCurrent: true,
    title: "Legal research report",
    createdAt: now,
    caseProfileHash: "hash",
    stale: false,
    sections: [{
      key: "APPLICABLE_LAW",
      heading: "Applicable law",
      blocks: [
        { kind: "PARAGRAPH", text: "First proposition.", claimIds: ["claim-1"] },
        { kind: "PARAGRAPH", text: "Second proposition.", claimIds: ["claim-2"] },
      ],
    }],
    claims: [
      {
        id: "claim-row-1",
        providerClaimId: "claim-1",
        basis: "LEGAL_AUTHORITY",
        text: "First proposition.",
        critical: true,
        profileFields: [],
        quoteText: null,
        verificationStatus: "SUPPORTED",
        verificationReason: "Supported.",
        citations: [citation("E1", "evidence-1", "chunk-1", "First excerpt")],
      },
      {
        id: "claim-row-2",
        providerClaimId: "claim-2",
        basis: "SYNTHESIS",
        text: "Second proposition.",
        critical: false,
        profileFields: [],
        quoteText: null,
        verificationStatus: "SUPPORTED",
        verificationReason: "Supported.",
        citations: [citation("E2", "evidence-2", "chunk-2", "Second excerpt")],
      },
    ],
  };
}

function citation(evidenceKey: string, researchEvidenceId: string, chunkId: string, excerpt: string) {
  return {
    evidenceKey,
    researchEvidenceId,
    chunkId,
    documentId: "document-1",
    provider: "INDIAN_KANOON",
    providerDocumentId: "123",
    title: "A v B",
    court: "Supreme Court of India",
    date: new Date("2024-01-01T00:00:00.000Z"),
    citation: "2024 SYNTHETIC 1",
    sourceUrl: "https://indiankanoon.org/doc/123/",
    excerpt,
  };
}

describe("buildCitationPresentation", () => {
  it("deduplicates one authority while retaining exact supporting excerpts", () => {
    const presentation = buildCitationPresentation(view());
    expect(presentation.sources).toHaveLength(1);
    expect(presentation.sources[0]).toMatchObject({
      number: 1,
      documentId: "document-1",
      providerDocumentId: "123",
      sourceUrl: "https://indiankanoon.org/doc/123/",
      excerpts: ["First excerpt", "Second excerpt"],
    });
    expect(presentation.citationNumbersByClaim).toEqual({
      "claim-1": [1],
      "claim-2": [1],
    });
  });

  it("uses only persisted source metadata and never an evidence key as a public citation", () => {
    const presentation = buildCitationPresentation(view());
    expect(presentation.sources[0]?.display).toContain("A v B");
    expect(presentation.sources[0]?.display).toContain("2024 SYNTHETIC 1");
    expect(presentation.sources[0]?.display).not.toContain("E1");
  });
});
