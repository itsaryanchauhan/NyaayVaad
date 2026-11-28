import { describe, expect, it } from "vitest";

import {
  isNormalRetrievalVisibility,
  profileMaintainedStatus,
  researchPlanSchema,
} from "@/domain/research";

describe("researchPlanSchema", () => {
  it("rejects narrative-length search queries", () => {
    expect(researchPlanSchema.safeParse({
      queries: [
        { query: "x".repeat(181), purpose: "A narrative drowning out the actual legal question" },
        { query: "notice service requirements", purpose: "Notice" },
        { query: "possession forum jurisdiction", purpose: "Forum" },
      ], keywords: [], statutes: [],
    }).success).toBe(false);
  });
  it("accepts three complementary bounded queries", () => {
    const parsed = researchPlanSchema.parse({
      queries: [
        { query: "wrongful termination Delhi labour law", purpose: "Issue and jurisdiction" },
        { query: "Industrial Disputes Act termination compensation", purpose: "Relevant statute" },
        { query: "dismissal without notice employee Delhi", purpose: "Factual pattern" },
      ],
      keywords: ["wrongful termination", "notice"],
      statutes: ["Industrial Disputes Act, 1947"],
    });

    expect(parsed.queries).toHaveLength(3);
  });

  it("rejects fewer than three queries and unknown properties", () => {
    expect(
      researchPlanSchema.safeParse({
        queries: [{ query: "one query", purpose: "too few" }],
        keywords: [],
        statutes: [],
        providerPrompt: "hidden",
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate query text after normalization", () => {
    expect(
      researchPlanSchema.safeParse({
        queries: [
          { query: "Wrongful termination Delhi", purpose: "Issue" },
          { query: " wrongful   termination delhi ", purpose: "Duplicate" },
          { query: "Industrial Disputes Act compensation", purpose: "Statute" },
        ],
        keywords: [],
        statutes: [],
      }).success,
    ).toBe(false);
  });
});

describe("profileMaintainedStatus", () => {
  it("reopens intake after material edits to completed or running cases", () => {
    expect(profileMaintainedStatus("REPORT_COMPLETE", true, false, true)).toBe("INTAKE");
    expect(profileMaintainedStatus("RESEARCHING", true, false, true)).toBe("INTAKE");
  });
  it("requires both profile completeness and explicit confirmation", () => {
    expect(profileMaintainedStatus("INTAKE", true, false)).toBe("INTAKE");
    expect(profileMaintainedStatus("INTAKE", true, true)).toBe("READY_FOR_RESEARCH");
    expect(profileMaintainedStatus("READY_FOR_RESEARCH", false, false)).toBe("INTAKE");
  });

  it("preserves every research lifecycle state", () => {
    expect(profileMaintainedStatus("RESEARCHING", false, false)).toBe("RESEARCHING");
    expect(profileMaintainedStatus("RESEARCH_COMPLETE", false, false)).toBe("RESEARCH_COMPLETE");
    expect(profileMaintainedStatus("RESEARCH_FAILED", true, true)).toBe("RESEARCH_FAILED");
  });
});

describe("normal retrieval visibility", () => {
  it("includes only documents explicitly classified public", () => {
    expect(isNormalRetrievalVisibility("PUBLIC")).toBe(true);
    expect(isNormalRetrievalVisibility("UNKNOWN")).toBe(false);
    expect(isNormalRetrievalVisibility("RESTRICTED")).toBe(false);
  });
});
