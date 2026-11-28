import { describe, expect, it } from "vitest";
import { GroqStructuredProvider } from "./groq-structured-provider";
import { buildCaseProfilePrompt, caseProfileSystemPrompt } from "@/ai/prompts/case-profile";
import { caseProfileExtractionSchema, mergeCaseProfile, type CaseProfileState } from "@/domain/case-profile";

describe.skipIf(process.env.RUN_INTAKE_INTEGRATION !== "1")("real intake readiness", () => {
  it("keeps a sparse complaint incomplete after location is supplied, then accepts substantive details", async () => {
    const provider = new GroqStructuredProvider({ apiKey: process.env.GROQ_API_KEY!, model: process.env.GROQ_STRUCTURED_MODEL! });
    let profile: CaseProfileState = {
      issue: null, issueConfidence: 0, jurisdiction: null, jurisdictionConfidence: 0,
      facts: null, factsConfidence: 0, desiredOutcome: null, desiredOutcomeConfidence: 0, completenessScore: 0,
    };
    const update = async (user: string) => {
      const extraction = await provider.generateStructured({
        system: caseProfileSystemPrompt, prompt: buildCaseProfilePrompt(profile, { user, documents: [] }),
        schemaName: "case profile", schema: caseProfileExtractionSchema,
      });
      profile = mergeCaseProfile(profile, extraction, 0.55);
    };
    await update("I got a job but the company refuses to pay me. I want my payment.");
    expect(profile.completenessScore).toBeLessThan(0.4);
    await update("This is in Delhi, India.");
    expect(profile.completenessScore).toBeLessThan(0.8);
    const sparseFacts = profile.facts;
    await update("I am an employee working as an office assistant for a small private company in Delhi since 1 January 2025. My written offer letter sets a monthly salary of Rs 25,000. I worked throughout July, August and September 2026 but have received none of those three salaries, totalling Rs 75,000. I remain employed. I emailed payroll on 5 and 15 October; the manager replied that cash-flow problems were delaying payment and promised payment by 31 October, but nothing arrived. I have my offer letter, attendance records, payslips, bank statements and those emails. No complaint or court proceeding has been filed. I want to recover that unpaid salary, not leave the job.");
    expect(profile.completenessScore).toBeGreaterThanOrEqual(0.8);
    expect(profile.facts).not.toBe(sparseFacts);
  }, 90_000);
});
