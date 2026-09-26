import { describe, expect, it } from "vitest";

import {
  canonicalIdentity,
  mergeCanonicalMetadata,
} from "@/legal/documents/canonical-document";

describe("canonical document identity", () => {
  it("deduplicates repeated searches by stable provider document identity", () => {
    expect(canonicalIdentity("INDIAN_KANOON", "123"))
      .toBe(canonicalIdentity("INDIAN_KANOON", "123"));
  });

  it("uses provider identity rather than similar metadata or content", () => {
    expect(canonicalIdentity("INDIAN_KANOON", "123"))
      .not.toBe(canonicalIdentity("INDIAN_KANOON", "124"));
  });

  it("fills improved metadata without erasing known values", () => {
    const merged = mergeCanonicalMetadata(
      {
        title: "A v. B",
        court: "Delhi High Court",
        citation: "2024 DHC 100",
        caseNumber: null,
        decisionDate: null,
        visibility: "PUBLIC",
        proceedingStatus: "UNKNOWN",
      },
      {
        title: "A v. B (Full Bench)",
        court: null,
        citation: null,
        caseNumber: "W.P.(C) 10/2024",
        decisionDate: new Date("2024-02-15T00:00:00.000Z"),
        visibility: "UNKNOWN",
        proceedingStatus: "DECIDED",
      },
    );

    expect(merged).toMatchObject({
      title: "A v. B (Full Bench)",
      court: "Delhi High Court",
      citation: "2024 DHC 100",
      caseNumber: "W.P.(C) 10/2024",
      visibility: "PUBLIC",
      proceedingStatus: "DECIDED",
    });
  });

  it("lets a restricted classification override a prior public classification", () => {
    const merged = mergeCanonicalMetadata(
      {
        title: "A",
        court: null,
        citation: null,
        caseNumber: null,
        decisionDate: null,
        visibility: "PUBLIC",
        proceedingStatus: "UNKNOWN",
      },
      {
        title: "A",
        court: null,
        citation: null,
        caseNumber: null,
        decisionDate: null,
        visibility: "RESTRICTED",
        proceedingStatus: "UNKNOWN",
      },
    );
    expect(merged.visibility).toBe("RESTRICTED");
  });
});
