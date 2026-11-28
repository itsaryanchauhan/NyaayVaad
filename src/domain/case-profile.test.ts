import { describe, expect, it } from "vitest";

import {
  calculateCompleteness,
  caseProfileExtractionSchema,
  mergeCaseProfile,
  type CaseProfileState,
} from "@/domain/case-profile";

const existing: CaseProfileState = {
  issue: "Unpaid salary",
  issueConfidence: 0.9,
  jurisdiction: "Delhi",
  jurisdictionConfidence: 0.85,
  facts: "Three months of salary remain unpaid.",
  factsConfidence: 0.8,
  desiredOutcome: "Recover the unpaid salary",
  desiredOutcomeConfidence: 0.78,
  completenessScore: 0.82,
};

describe("caseProfileExtractionSchema", () => {
  it("rejects unknown properties and out-of-range confidence", () => {
    const invalid = {
      issue: { value: "Dismissal", confidence: 1.2, source: "guess" },
      jurisdiction: { value: null, confidence: 0 },
      facts: { value: null, confidence: 0 },
      desiredOutcome: { value: null, confidence: 0 },
      completeness: 0.1,
    };

    expect(caseProfileExtractionSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects blank non-null values", () => {
    const invalid = {
      issue: { value: "   ", confidence: 0.7 },
      jurisdiction: { value: null, confidence: 0 },
      facts: { value: null, confidence: 0 },
      desiredOutcome: { value: null, confidence: 0 },
      completeness: 0.1,
    };

    expect(caseProfileExtractionSchema.safeParse(invalid).success).toBe(false);
  });
});

describe("mergeCaseProfile", () => {
  it("does not increase readiness using details rejected by the merge", () => {
    const merged = mergeCaseProfile(
      { ...existing, factsConfidence: 1, completenessScore: 0.3 },
      {
        issue: { value: null, confidence: 0 },
        jurisdiction: { value: null, confidence: 0 },
        facts: { value: "A different, detailed account not accepted by the merge.", confidence: 0.7 },
        desiredOutcome: { value: null, confidence: 0 },
        completeness: 0.95,
      }, 0.55,
    );
    expect(merged.facts).toBe(existing.facts);
    expect(merged.completenessScore).toBeLessThanOrEqual(0.3);
  });
  it("does not treat clearly extracted but sparse facts as a research-ready intake", () => {
    const merged = mergeCaseProfile(
      { ...existing, issue: null, jurisdiction: null, facts: null, desiredOutcome: null },
      {
        issue: { value: "Company refusing to pay", confidence: 1 },
        jurisdiction: { value: "Delhi", confidence: 1 },
        facts: { value: "I got a job but the company refuses to pay me.", confidence: 1 },
        desiredOutcome: { value: "Payment for work done", confidence: 1 },
        completeness: 0.3,
      },
      0.55,
    );
    expect(merged.completenessScore).toBe(0.3);
  });

  it("does not erase existing values when extraction omits them", () => {
    const merged = mergeCaseProfile(
      existing,
      {
        issue: { value: null, confidence: 0 },
        jurisdiction: { value: null, confidence: 0 },
        facts: { value: "Salary has been unpaid since January.", confidence: 0.92 },
        desiredOutcome: { value: null, confidence: 0 },
        completeness: 0.7,
      },
      0.55,
    );

    expect(merged.issue).toBe("Unpaid salary");
    expect(merged.jurisdiction).toBe("Delhi");
    expect(merged.facts).toBe("Salary has been unpaid since January.");
  });

  it("rejects a lower-confidence contradiction", () => {
    const merged = mergeCaseProfile(
      existing,
      {
        issue: { value: "Property dispute", confidence: 0.7 },
        jurisdiction: { value: null, confidence: 0 },
        facts: { value: null, confidence: 0 },
        desiredOutcome: { value: null, confidence: 0 },
        completeness: 0.4,
      },
      0.55,
    );

    expect(merged.issue).toBe("Unpaid salary");
    expect(merged.issueConfidence).toBe(0.9);
  });

  it("accepts an explicit higher-confidence correction", () => {
    const merged = mergeCaseProfile(
      existing,
      {
        issue: { value: "Wrongful termination", confidence: 0.96 },
        jurisdiction: { value: null, confidence: 0 },
        facts: { value: null, confidence: 0 },
        desiredOutcome: { value: null, confidence: 0 },
        completeness: 0.5,
      },
      0.55,
    );

    expect(merged.issue).toBe("Wrongful termination");
    expect(merged.issueConfidence).toBe(0.96);
  });
});

describe("calculateCompleteness", () => {
  it("returns zero for an empty profile", () => {
    expect(
      calculateCompleteness({
        issue: null,
        issueConfidence: 0,
        jurisdiction: null,
        jurisdictionConfidence: 0,
        facts: null,
        factsConfidence: 0,
        desiredOutcome: null,
        desiredOutcomeConfidence: 0,
        completenessScore: 0,
      }),
    ).toBe(0);
  });

  it("caps a three-field profile below readiness when jurisdiction is missing", () => {
    expect(
      calculateCompleteness({
        issue: "Wrongful termination",
        issueConfidence: 1,
        jurisdiction: null,
        jurisdictionConfidence: 0,
        facts: "The employer terminated the user without notice.",
        factsConfidence: 1,
        desiredOutcome: "Compensation",
        desiredOutcomeConfidence: 1,
        completenessScore: 0,
      }),
    ).toBe(0.75);
  });

  it("weights a fully populated profile deterministically", () => {
    expect(calculateCompleteness(existing)).toBe(0.836);
  });
});
