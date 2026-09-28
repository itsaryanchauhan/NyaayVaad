import { describe, expect, it } from "vitest";

import {
  claimVerificationOutputSchema,
  structuredLegalReportSchema,
  type StructuredLegalReport,
} from "@/domain/report";
import { profileMaintainedStatus } from "@/domain/research";

function validReport(): StructuredLegalReport {
  const sectionKeys = [
    "CASE_OVERVIEW",
    "FACTS",
    "LEGAL_ISSUES",
    "APPLICABLE_LAW",
    "PRECEDENTS",
    "ANALYSIS",
    "NEXT_STEPS",
    "LIMITATIONS",
  ] as const;

  return {
    title: "Legal research report",
    claims: [
      {
        id: "claim-1",
        basis: "CASE_PROFILE",
        text: "The user describes a tenancy dispute.",
        critical: false,
        evidenceIds: [],
        profileFields: ["issue"],
        quote: null,
      },
      {
        id: "claim-2",
        basis: "LEGAL_AUTHORITY",
        text: "The cited decision discusses notice requirements.",
        critical: true,
        evidenceIds: ["E1"],
        profileFields: [],
        quote: { text: "reasonable notice", evidenceId: "E1" },
      },
    ],
    sections: sectionKeys.map((key, position) => ({
      key,
      heading: key.replaceAll("_", " "),
      blocks: [
        {
          kind: position === 7 ? "BULLET" : "PARAGRAPH",
          text: position === 7
            ? "The available evidence is limited."
            : position === 0
              ? "The user describes a tenancy dispute."
              : "The cited decision discusses notice requirements.",
          claimIds: position === 7 ? [] : [position === 0 ? "claim-1" : "claim-2"],
        },
      ],
    })),
    limitations: ["The report is limited to the retrieved public material."],
  } as StructuredLegalReport;
}

describe("structuredLegalReportSchema", () => {
  it("accepts a complete report with profile and evidence-backed claims", () => {
    expect(structuredLegalReportSchema.safeParse(validReport()).success).toBe(true);
  });

  it("rejects duplicate and dangling claim references", () => {
    const duplicate = validReport();
    duplicate.claims.push({ ...duplicate.claims[0]! });
    expect(structuredLegalReportSchema.safeParse(duplicate).success).toBe(false);

    const dangling = validReport();
    dangling.sections[0]!.blocks[0]!.claimIds = ["claim-missing"];
    expect(structuredLegalReportSchema.safeParse(dangling).success).toBe(false);
  });

  it("requires legal claims to cite evidence and profile claims to name fields", () => {
    const missingEvidence = validReport();
    missingEvidence.claims[1]!.evidenceIds = [];
    expect(structuredLegalReportSchema.safeParse(missingEvidence).success).toBe(false);

    const missingField = validReport();
    missingField.claims[0]!.profileFields = [];
    expect(structuredLegalReportSchema.safeParse(missingField).success).toBe(false);
  });

  it("rejects a quote that is not linked to one of the claim evidence ids", () => {
    const report = validReport();
    report.claims[1]!.quote = { text: "invented quote", evidenceId: "E2" };
    expect(structuredLegalReportSchema.safeParse(report).success).toBe(false);
  });

  it("requires every report section exactly once", () => {
    const report = validReport();
    report.sections.pop();
    expect(structuredLegalReportSchema.safeParse(report).success).toBe(false);
  });

  it("rejects generated URLs and HTML", () => {
    const url = validReport();
    url.claims[1]!.text = "See https://invented.example/case";
    expect(structuredLegalReportSchema.safeParse(url).success).toBe(false);

    const html = validReport();
    html.sections[0]!.blocks[0]!.text = "<script>alert(1)</script>";
    expect(structuredLegalReportSchema.safeParse(html).success).toBe(false);
  });

  it("rejects displayed substantive prose that is not itself the verified claim", () => {
    const report = validReport();
    report.sections[0]!.blocks[0]!.text = "A broader proposition that was never verified.";
    expect(structuredLegalReportSchema.safeParse(report).success).toBe(false);
  });
});

describe("claimVerificationOutputSchema", () => {
  it("accepts a bounded semantic verification response", () => {
    expect(
      claimVerificationOutputSchema.safeParse({
        status: "SUPPORTED",
        reason: "E1 directly states the proposition.",
        supportingEvidenceIds: ["E1"],
      }).success,
    ).toBe(true);
  });

  it("rejects unsupported status values and duplicate evidence ids", () => {
    expect(
      claimVerificationOutputSchema.safeParse({
        status: "INVALID_REFERENCE",
        reason: "Invalid id",
        supportingEvidenceIds: [],
      }).success,
    ).toBe(false);
    expect(
      claimVerificationOutputSchema.safeParse({
        status: "SUPPORTED",
        reason: "Duplicate ids",
        supportingEvidenceIds: ["E1", "E1"],
      }).success,
    ).toBe(false);
  });
});

describe("report lifecycle preservation", () => {
  it("does not let case-profile maintenance regress report states", () => {
    expect(profileMaintainedStatus("GENERATING_REPORT", false, false)).toBe("GENERATING_REPORT");
    expect(profileMaintainedStatus("REPORT_COMPLETE", false, false)).toBe("REPORT_COMPLETE");
    expect(profileMaintainedStatus("REPORT_FAILED", true, true)).toBe("REPORT_FAILED");
  });
});
