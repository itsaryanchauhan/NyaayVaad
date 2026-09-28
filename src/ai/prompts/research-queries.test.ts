import { describe, expect, it } from "vitest";

import { buildResearchQueryPrompt } from "@/ai/prompts/research-queries";

describe("buildResearchQueryPrompt", () => {
  it("forbids inventing statute names that are absent from case state", () => {
    const prompt = buildResearchQueryPrompt({
      issue: "Rent increase dispute",
      issueConfidence: 0.9,
      jurisdiction: "Delhi, India",
      jurisdictionConfidence: 0.9,
      facts: "A fixed-term lease sets the rent.",
      factsConfidence: 0.9,
      desiredOutcome: "Compensation",
      desiredOutcomeConfidence: 0.9,
      completenessScore: 0.9,
    }, null);

    expect(prompt).toContain("Do not name a statute or section unless it appears verbatim in CASE_STATE_JSON");
    expect(prompt).toContain('"statutes" must be []');
  });
});
