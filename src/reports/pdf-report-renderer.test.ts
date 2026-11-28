import { PDFParse } from "pdf-parse";
import { describe, expect, it } from "vitest";

import type { LegalReportView } from "@/repositories/contracts";
import { PdfKitReportRenderer } from "@/reports/pdf-report-renderer";

function report(): LegalReportView {
  const now = new Date("2026-09-26T00:00:00.000Z");
  return {
    id: "report-1",
    caseId: "case-1",
    caseTitle: "न्याय synthetic matter",
    version: 2,
    isCurrent: true,
    title: "NyaayVaad Legal Research Report",
    createdAt: now,
    caseProfileHash: "private-profile-hash",
    stale: false,
    sections: [{
      key: "ANALYSIS",
      heading: "Evidence-grounded analysis",
      blocks: [{ kind: "PARAGRAPH", text: "The authority discusses reasonable notice.", claimIds: ["claim-1"] }],
    }],
    claims: [{
      id: "claim-row-1",
      providerClaimId: "claim-1",
      basis: "LEGAL_AUTHORITY",
      text: "The authority discusses reasonable notice.",
      critical: true,
      profileFields: [],
      quoteText: null,
      verificationStatus: "SUPPORTED",
      verificationReason: "E1 directly supports the claim.",
      citations: [{
        evidenceKey: "E1",
        researchEvidenceId: "research-evidence-1",
        chunkId: "chunk-1",
        documentId: "document-1",
        provider: "INDIAN_KANOON",
        providerDocumentId: "123",
        title: "A v B",
        court: "Supreme Court of India",
        date: new Date("2024-01-01T00:00:00.000Z"),
        citation: "2024 SYNTHETIC 1",
        sourceUrl: "https://indiankanoon.org/doc/123/",
        excerpt: "The authority discusses reasonable notice.",
      }],
    }],
  };
}

describe("PdfKitReportRenderer", () => {
  it("keeps long report text above the page footer", async () => {
    const fixture = report();
    fixture.sections[0]!.blocks[0]!.text = "The authority discusses reasonable notice. ".repeat(220);
    const bytes = await new PdfKitReportRenderer().renderPdf(fixture);
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const document = await getDocument({ data: bytes }).promise;
    try {
      expect(document.numPages).toBeGreaterThan(1);
      for (let index = 1; index <= document.numPages; index++) {
        const page = await document.getPage(index);
        const content = await page.getTextContent();
        expect(content.items.some((item) => "str" in item && item.str.startsWith("NyaayVaad | Page")), `page ${index} footer`).toBe(true);
        const body = content.items.filter((item) => "str" in item && item.str.trim() && !item.str.startsWith("NyaayVaad | Page"));
        expect(body.length, `page ${index} has report content`).toBeGreaterThan(0);
        for (const item of body) {
          if ("transform" in item) expect(item.transform[5], `page ${index}: ${item.str}`).toBeGreaterThanOrEqual(80);
        }
      }
    } finally { await document.destroy(); }
  });
  it("produces a readable PDF from persisted verified content", async () => {
    const bytes = await new PdfKitReportRenderer().renderPdf(report());
    expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe("%PDF");

    const parser = new PDFParse({ data: bytes });
    const parsed = await parser.getText();
    await parser.destroy();

    expect(parsed.text).toContain("NyaayVaad Legal Research Report");
    expect(parsed.text).toContain("Report version 2");
    expect(parsed.text).toContain("Evidence-grounded analysis");
    expect(parsed.text).toContain("The authority discusses reasonable notice. [1]");
    expect(parsed.text).toContain("A v B");
    expect(parsed.text).toContain("2024 SYNTHETIC 1");
    expect(parsed.text).toContain("AI-assisted legal information");
    expect(parsed.text.replace(/\s+/g, "")).toContain("न्याय");
  });

  it("excludes internal evidence ids, profile hashes, prompts, and verification debug text", async () => {
    const bytes = await new PdfKitReportRenderer().renderPdf(report());
    const parser = new PDFParse({ data: bytes });
    const parsed = await parser.getText();
    await parser.destroy();

    expect(parsed.text).not.toContain("E1");
    expect(parsed.text).not.toContain("private-profile-hash");
    expect(parsed.text).not.toContain("directly supports the claim");
    expect(parsed.text).not.toContain("system prompt");
  });
});
