import { describe, expect, it } from "vitest";
import { reportQualityIssues } from "./report-quality";
import type { StructuredLegalReport } from "./report";

function report(): StructuredLegalReport {
  return {
    title: "Research",
    claims: [
      { id: "claim-1", basis: "CASE_PROFILE", text: "The user reports receiving notice.", critical: false, evidenceIds: [], profileFields: ["facts"], quote: null },
      { id: "claim-2", basis: "SYNTHESIS", text: "Compare the reported notice with the agreement's termination clause because the cited decision makes contractual notice relevant.", critical: false, evidenceIds: ["E1"], profileFields: ["facts"], quote: null },
    ],
    sections: [
      { key: "FACTS", heading: "Facts", blocks: [{ kind: "PARAGRAPH", text: "The user reports receiving notice.", claimIds: ["claim-1"] }] },
      { key: "NEXT_STEPS", heading: "Next steps", blocks: [{ kind: "BULLET", text: "Compare the reported notice with the agreement's termination clause because the cited decision makes contractual notice relevant.", claimIds: ["claim-2"] }] },
    ],
    limitations: ["No complete agreement was supplied."],
  };
}

describe("reportQualityIssues", () => {
  it("rejects a historical profile fact substituted for prospective next steps", () => {
    const value = report();
    value.sections[1]!.blocks = [{ ...value.sections[0]!.blocks[0]! }];
    expect(reportQualityIssues(value)).toEqual(expect.arrayContaining([
      expect.objectContaining({ sectionKey: "NEXT_STEPS", claimIds: ["claim-1"], reason: expect.stringContaining("prospective") }),
    ]));
  });

  it("rejects duplicate prose even under a fresh claim identifier and different capitalization", () => {
    const value = report();
    value.claims.push({ ...value.claims[0]!, id: "claim-3", text: "The USER reports receiving notice!" });
    value.sections.push({ key: "LEGAL_ISSUES", heading: "Issues", blocks: [{ kind: "BULLET", text: value.claims[2]!.text, claimIds: ["claim-3"] }] });
    expect(reportQualityIssues(value)).toEqual(expect.arrayContaining([
      expect.objectContaining({ sectionKey: "LEGAL_ISSUES", reason: expect.stringContaining("duplicates") }),
    ]));
  });

  it("accepts a grounded investigative action without imposing a source quota", () => {
    expect(reportQualityIssues(report())).toEqual([]);
  });

  it("requires next-step synthesis to identify both case facts and legal evidence", () => {
    const value = report();
    value.claims[1]!.profileFields = [];
    expect(reportQualityIssues(value)).toEqual(expect.arrayContaining([
      expect.objectContaining({ sectionKey: "NEXT_STEPS", claimIds: ["claim-2"] }),
    ]));
  });
});
