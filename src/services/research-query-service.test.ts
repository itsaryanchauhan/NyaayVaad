import { describe, expect, it } from "vitest";

import type { StructuredInput, StructuredProvider } from "@/ai/interfaces/structured-provider";
import type { CaseProfileState } from "@/domain/case-profile";
import { ResearchQueryService } from "@/services/research-query-service";

const profile: CaseProfileState = {
  issue: "Wrongful termination",
  issueConfidence: 0.92,
  jurisdiction: "Delhi",
  jurisdictionConfidence: 0.96,
  facts: "The employee was dismissed without notice after asking for unpaid salary.",
  factsConfidence: 0.88,
  desiredOutcome: "Compensation and unpaid salary",
  desiredOutcomeConfidence: 0.84,
  completenessScore: 0.89,
};

const validPlan = {
  queries: [
    { query: "wrongful termination Delhi labour law", purpose: "Issue and jurisdiction" },
    { query: "dismissal compensation remedies", purpose: "Remedies" },
    { query: "termination without notice unpaid salary", purpose: "Factual pattern" },
  ],
  keywords: ["wrongful termination", "unpaid salary"],
  statutes: [],
};

describe("ResearchQueryService", () => {
  it("repairs unsupported code acronyms instead of searching with invented law labels", async () => {
    let calls = 0;
    const clean = { ...validPlan, statutes: [], queries: validPlan.queries.map((q, i) => i === 1 ? { query: "dismissal compensation remedies", purpose: "Remedies" } : q) };
    const provider: StructuredProvider = { generateStructured: async <T,>() => {
      calls++;
      return (calls === 1 ? { ...clean, queries: [{ query: "CPC untraced report investigation", purpose: "Procedure" }, ...clean.queries.slice(1)] } : clean) as T;
    } };
    const result = await new ResearchQueryService(provider).generate(profile, null);
    expect(calls).toBe(2);
    expect(result).toEqual(clean);
  });
  it("keeps case content out of system instructions and validates a structured plan", async () => {
    let captured: StructuredInput<unknown> | undefined;
    const provider: StructuredProvider = {
      generateStructured: async <T,>(input: StructuredInput<T>) => {
        captured = input as StructuredInput<unknown>;
        return validPlan as T;
      },
    };

    const result = await new ResearchQueryService(provider).generate(
      profile,
      "Earlier conversation summary.",
    );

    expect(result).toEqual(validPlan);
    expect(captured?.system).not.toContain(profile.facts);
    expect(captured?.prompt).toContain(JSON.stringify(profile.facts));
    expect(captured?.schemaName).toBe("legal research plan");
  });

  it("rejects malformed output even when a provider implementation returns it", async () => {
    const provider: StructuredProvider = {
      generateStructured: async <T,>() =>
        ({ queries: [], keywords: [], statutes: [], extra: true }) as T,
    };

    await expect(new ResearchQueryService(provider).generate(profile, null)).rejects.toThrow();
  });
});

