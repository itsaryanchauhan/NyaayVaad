import { describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";
import type { ReportGenerationInput, StructuredLegalReport } from "@/domain/report";
import {
  GeminiClaimVerificationProvider,
  GeminiReportProvider,
} from "@/ai/providers/gemini-report-providers";

const sections = [
  "CASE_OVERVIEW",
  "FACTS",
  "LEGAL_ISSUES",
  "APPLICABLE_LAW",
  "PRECEDENTS",
  "ANALYSIS",
  "NEXT_STEPS",
  "LIMITATIONS",
] as const;

function report() {
  const claims: StructuredLegalReport["claims"] = [
    { id: "claim-1", basis: "LEGAL_AUTHORITY", text: "The authority discusses notice.", critical: true, evidenceIds: ["E1"], profileFields: [], quote: null },
    { id: "claim-2", basis: "SYNTHESIS", text: "The reported notice must be compared with the contractual condition.", critical: false, evidenceIds: ["E1"], profileFields: ["facts"], quote: null },
    { id: "claim-3", basis: "SYNTHESIS", text: "The reported service does not establish the notice wording.", critical: false, evidenceIds: ["E1"], profileFields: ["facts"], quote: null },
    { id: "claim-4", basis: "SYNTHESIS", text: "Compare the reported notice with the agreement to check the condition.", critical: false, evidenceIds: ["E1"], profileFields: ["facts"], quote: null },
  ];
  const value: StructuredLegalReport = {
    title: "Legal research report", claims,
    sections: sections.map(key => ({ key, heading: key.replaceAll("_", " "), blocks: key === "LIMITATIONS" ? [{ kind: "BULLET", text: "Evidence is limited.", claimIds: [] }] : (key === "ANALYSIS" ? claims.slice(1, 3) : key === "NEXT_STEPS" ? claims.slice(3) : claims.slice(0, 1)).map(c => ({kind: "PARAGRAPH", text: c.text, claimIds: [c.id]})) })),
    limitations: ["Evidence is limited."],
  };
  return { ...value, researchPlan: { sourceReview: [{ evidenceId: "E1", relevance: "MATERIAL", reason: "Notice condition" }], issues: [{ question: "Does notice meet the condition?", evidenceIds: ["E1"], analysisClaimIds: ["claim-2"], alternativeOrLimit: "Wording unknown", counterAnalysisClaimIds: ["claim-3"], nextStepClaimIds: ["claim-4"], limitationIndexes: [0] }] } };

}

function input(): ReportGenerationInput {
  return {
    caseProfile: {
      issue: "Tenancy dispute",
      jurisdiction: "Delhi",
      facts: "Notice was served.",
      desiredOutcome: "Possession",
    },
    caseProfileHash: "hash",
    researchResultId: "result-1",
    researchSummary: { keywords: ["notice"], statutes: ["Synthetic Act"] },
    evidence: [{
      evidenceId: "E1",
      researchEvidenceId: "re-1",
      chunkId: "chunk-1",
      documentId: "doc-1",
      provider: "INDIAN_KANOON",
      providerDocumentId: "123",
      title: "A v B",
      court: "Supreme Court of India",
      date: "2024-01-01",
      citation: "2024 SYNTHETIC 1",
      sourceUrl: "https://indiankanoon.org/doc/123/",
      content: "The authority discusses reasonable notice.",
      relevanceScore: 0.9,
      statutes: ["Synthetic Act"],
    }],
  };
}

function geminiResponse(payload: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      usageMetadata: { promptTokenCount: 101, candidatesTokenCount: 52 },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

describe("GeminiReportProvider", () => {
  it("restores an omitted limitations section from the provider's existing limitation prose", async () => {
    const value = report(); value.sections = value.sections.filter(section => section.key !== "LIMITATIONS");
    const fetcher = vi.fn().mockImplementation(async () => geminiResponse(value));
    const provider = new GeminiReportProvider({ apiKey: "test", model: "test", timeoutMs: 1000, fetch: fetcher });
    const output = await provider.generateReport(input());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(output.report.sections.find(section => section.key === "LIMITATIONS")?.blocks).toEqual([{ kind: "BULLET", text: "Evidence is limited.", claimIds: [] }]);
  });

  it("canonicalizes an explicit limitation-only plan entry without inventing claims or another request", async () => {
    const value = report();
    value.researchPlan.issues.push({ question: "Which unavailable procedure applies?", evidenceIds: [], analysisClaimIds: [], alternativeOrLimit: "Authority unavailable", counterAnalysisClaimIds: [], nextStepClaimIds: [], limitationIndexes: [0] });
    const fetcher = vi.fn().mockImplementation(async () => geminiResponse(value));
    const provider = new GeminiReportProvider({ apiKey: "test", model: "test", timeoutMs: 1000, fetch: fetcher });
    const output = await provider.generateReport(input());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(output.report.limitations).toEqual(["Evidence is limited."]);
    expect(output.report.claims).toEqual(value.claims);
  });

  it("returns only a Zod-validated structured report and usage", async () => {
    const fetcher = vi.fn().mockResolvedValue(geminiResponse(report()));
    const provider = new GeminiReportProvider({
      apiKey: "secret",
      model: "gemini-report",
      timeoutMs: 10_000,
      fetch: fetcher,
    });

    const output = await provider.generateReport(input());

    expect(output.report.title).toBe("Legal research report");
    expect(output.usage).toEqual({ inputTokens: 101, outputTokens: 52 });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-report:generateContent");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe("secret");
    expect(JSON.parse(String(init.body)).generationConfig.responseMimeType).toBe("application/json");
  });

  it("flattens section-local provider claims into the existing persisted report format", async () => {
    const value = report();
    const local = { title: value.title, limitations: value.limitations, researchPlan: value.researchPlan, sections: value.sections.map((section, index) => ({ key: section.key, heading: section.heading, claims: section.key === "LIMITATIONS" ? [] : section.blocks.map(block => ({ ...value.claims.find(c => c.id === block.claimIds[0])!, ...(index < 5 ? { id: `claim-${10 + index}` } : {}) })) })) };
    const fetcher = vi.fn().mockImplementation(async () => geminiResponse(local));
    const provider = new GeminiReportProvider({ apiKey: "secret", model: "test", timeoutMs: 10_000, fetch: fetcher });
    const output = await provider.generateReport(input());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(output.report.sections.find(s => s.key === "ANALYSIS")!.blocks.map(b => b.claimIds)).toEqual([["claim-2"], ["claim-3"]]);
    expect(output.report.claims.find(c => c.id === "claim-2")!.evidenceIds).toEqual(["E1"]);
    expect(output.report.sections[0]!.blocks[0]!.text).toBe(output.report.claims[0]!.text);
  });

  it("discovers material questions independently and repairs a draft that omits a planned authority gap", async () => {
    const request = input();
    request.evidence.push({ ...request.evidence[0]!, evidenceId: "E2", documentId: "doc-2", researchEvidenceId: "re-2" });
    const draft = report();
    draft.researchPlan.sourceReview.push({ evidenceId: "E2", relevance: "EXCLUDED", reason: "Different unhelpful proceeding" });
    const repaired = { ...draft, researchPlan: { ...draft.researchPlan, evidenceGaps: [{ question: "Which rent regime applies?", limitationIndexes: [0] }] } };
    const issue = { question: draft.researchPlan.issues[0]!.question, relevanceToReportedFacts: "Notice reported", evidenceIds: ["E1"], governingCondition: "Contractual notice", competingPositionOrLimit: "Wording absent", treatment: "ANALYZE" };
    const fetcher = vi.fn().mockResolvedValueOnce(geminiResponse({ issues: [issue, { ...issue, question: "Which rent regime applies?", evidenceIds: [], treatment: "LIMITATION" }] })).mockResolvedValueOnce(geminiResponse(draft)).mockResolvedValueOnce(geminiResponse(repaired));
    const provider = new GeminiReportProvider({ apiKey: "secret", model: "test", timeoutMs: 10_000, fetch: fetcher });
    const output = await provider.generateReport(request);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).contents[0].parts[0].text).toContain("independentIssuePlan");
    expect(JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body)).contents[0].parts[0].text).toContain("Which rent regime applies?");
    expect(output.report).not.toHaveProperty("researchPlan");
    expect(output.usage).toEqual({ inputTokens: 303, outputTokens: 156 });
  });

  it("reuses the independent issue scope for a repair of the identical profile and evidence", async () => {
    const request = input();
    request.evidence.push({ ...request.evidence[0]!, evidenceId: "E2", documentId: "doc-2", researchEvidenceId: "re-2" });
    const draft = report();
    draft.researchPlan.sourceReview.push({ evidenceId: "E2", relevance: "EXCLUDED", reason: "Duplicate rule" });
    const issue = { question: draft.researchPlan.issues[0]!.question, relevanceToReportedFacts: "Notice reported", evidenceIds: ["E1"], governingCondition: "Notice condition", competingPositionOrLimit: "Wording missing", treatment: "ANALYZE" };
    const fetcher = vi.fn().mockResolvedValueOnce(geminiResponse({ issues: [issue] })).mockResolvedValueOnce(geminiResponse(draft)).mockResolvedValueOnce(geminiResponse(draft));
    const provider = new GeminiReportProvider({ apiKey: "secret", model: "test", timeoutMs: 10_000, fetch: fetcher });
    const first = await provider.generateReport(request);
    const repaired = await provider.generateReport({ ...request, repair: { originalReport: first.report, rejectedClaims: [] } });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(repaired.usage).toEqual({ inputTokens: 101, outputTokens: 52 });
  });

  it("requires the editorial plan on new generation responses while returning only persisted report fields", async () => {
    const legacy: Partial<ReturnType<typeof report>> = { ...report() };
    delete legacy.researchPlan;
    const fetcher = vi.fn().mockResolvedValueOnce(geminiResponse(legacy)).mockResolvedValueOnce(geminiResponse(report()));
    const provider = new GeminiReportProvider({ apiKey: "secret", model: "test", timeoutMs: 10_000, fetch: fetcher });
    const output = await provider.generateReport(input());
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(output.report).not.toHaveProperty("researchPlan");
  });

  it("repairs an editorial plan whose analysis is absent from the displayed report", async () => {
    const value = report();
    value.claims[0]!.evidenceIds = [];
    const researchPlan = { sourceReview: [{ evidenceId: "E1", relevance: "MATERIAL", reason: "Notice" }], issues: [{ question: "Does notice satisfy the rule?", evidenceIds: ["E1"], analysisClaimIds: ["claim-missing"], alternativeOrLimit: "Delivery is unproven", counterAnalysisClaimIds: ["claim-alternative"], nextStepClaimIds: ["claim-action"], limitationIndexes: [0] }] };
    const fetcher = vi.fn().mockImplementation(async () => geminiResponse({ ...value, researchPlan }));
    const provider = new GeminiReportProvider({ apiKey: "secret", model: "test", timeoutMs: 10_000, fetch: fetcher });
    await expect(provider.generateReport(input())).rejects.toMatchObject({ code: "PROVIDER_MALFORMED_RESPONSE" });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const body = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body));
    expect(body.contents[0].parts[0].text).toContain("source-grounded analysis");
  });

  it("rejects malformed JSON and schema-invalid output", async () => {
    const malformed = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "not-json" }] } }] })),
    );
    const provider = new GeminiReportProvider({
      apiKey: "secret",
      model: "gemini-report",
      timeoutMs: 10_000,
      fetch: malformed,
    });
    await expect(provider.generateReport(input())).rejects.toMatchObject({
      code: "PROVIDER_MALFORMED_RESPONSE",
    });

    malformed
      .mockResolvedValueOnce(geminiResponse({ title: "missing fields" }))
      .mockResolvedValueOnce(geminiResponse({ title: "still missing fields" }));
    await expect(provider.generateReport(input())).rejects.toMatchObject({
      code: "PROVIDER_MALFORMED_RESPONSE",
    });
  });

  it("makes one bounded structural repair request before rejecting model drift", async () => {
    const malformed = report();
    malformed.claims[0]!.evidenceIds = ["not-an-evidence-id"];
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(geminiResponse(malformed))
      .mockResolvedValueOnce(geminiResponse(report()));
    const provider = new GeminiReportProvider({
      apiKey: "secret",
      model: "gemini-report",
      timeoutMs: 10_000,
      fetch: fetcher,
    });

    const output = await provider.generateReport(input());

    expect(output.report.claims[0]?.id).toBe("claim-1");
    expect(output.usage).toEqual({ inputTokens: 202, outputTokens: 104 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const repairBody = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    expect(repairBody.contents[0]?.parts[0]?.text).toContain("allowedEvidenceIds");
    expect(repairBody.contents[0]?.parts[0]?.text).toContain("claim-1");
  });

  it("normalizes provider-only claim ids and splits multi-claim display blocks without changing evidence", async () => {
    const malformed = report();
    malformed.claims[0]!.basis = "SYNTHESIS";
    malformed.claims[0]!.profileFields = ["facts"];
    malformed.claims = [
      { ...malformed.claims[0]!, id: "CLAIM_1" },
      {
        ...malformed.claims[0]!,
        id: "CLAIM_2",
        text: "The authority also discusses rent agreements.",
      },
    ];
    malformed.sections[0]!.blocks[0] = {
      kind: "PARAGRAPH",
      text: "Combined prose that must not bypass claim verification.",
      claimIds: ["CLAIM_1", "CLAIM_2"],
    };
    for (const section of malformed.sections.slice(1, -1)) {
      section.blocks[0]!.claimIds = ["CLAIM_1"];
    }
    malformed.sections.find(s => s.key === "ANALYSIS")!.blocks = [{ kind: "PARAGRAPH", text: "Combined", claimIds: ["CLAIM_1", "CLAIM_2"] }];
    malformed.researchPlan.issues[0]!.analysisClaimIds = ["CLAIM_1"];
    malformed.researchPlan.issues[0]!.counterAnalysisClaimIds = ["CLAIM_2"];
    malformed.researchPlan.issues[0]!.nextStepClaimIds = ["CLAIM_1"];
    const fetcher = vi.fn().mockResolvedValue(geminiResponse(malformed));
    const provider = new GeminiReportProvider({
      apiKey: "secret",
      model: "gemini-report",
      timeoutMs: 10_000,
      fetch: fetcher,
    });

    const output = await provider.generateReport(input());

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(output.report.claims.map(({ id }) => id)).toEqual(["claim-1", "claim-2"]);
    expect(output.report.sections[0]?.blocks).toEqual([
      {
        kind: "PARAGRAPH",
        text: "The authority discusses notice.",
        claimIds: ["claim-1"],
      },
      {
        kind: "PARAGRAPH",
        text: "The authority also discusses rent agreements.",
        claimIds: ["claim-2"],
      },
    ]);
    expect(output.report.claims[0]?.evidenceIds).toEqual(["E1"]);
  });

  it("uses existing limitation text when the provider leaves the required limitations section empty", async () => {
    const value = report();
    value.sections.find(({ key }) => key === "LIMITATIONS")!.blocks = [];
    const fetcher = vi.fn().mockImplementation(async () => geminiResponse(value));
    const generator = new GeminiReportProvider({ apiKey: "test-key", model: "test-model", timeoutMs: 1_000, fetch: fetcher });
    const generated = await generator.generateReport(input());
    expect(generated.report.sections.find(({ key }) => key === "LIMITATIONS")!.blocks).toEqual([
      { kind: "BULLET", text: "Evidence is limited.", claimIds: [] },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("preserves valid claim identifiers so repair attempts can target the same claims", async () => {
    const repaired = report();
    repaired.claims[0]!.id = "claim-7";
    for (const section of repaired.sections.slice(0, -1)) {
      for (const block of section.blocks) block.claimIds = block.claimIds.map(id => id === "claim-1" ? "claim-7" : id);
    }
    const fetcher = vi.fn().mockResolvedValue(geminiResponse(repaired));
    const provider = new GeminiReportProvider({
      apiKey: "secret",
      model: "gemini-report",
      timeoutMs: 10_000,
      fetch: fetcher,
    });

    const output = await provider.generateReport(input());

    expect(output.report.claims[0]?.id).toBe("claim-7");
    expect(output.report.sections[0]?.blocks[0]?.claimIds).toEqual(["claim-7"]);
  });

  it("classifies rate limits, authentication errors, and timeouts safely", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("forbidden", { status: 403 }))
      .mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    const provider = new GeminiReportProvider({
      apiKey: "secret",
      model: "gemini-report",
      timeoutMs: 10_000,
      fetch: fetcher,
      maxRetries: 0,
    });

    await expect(provider.generateReport(input())).rejects.toMatchObject({ code: "PROVIDER_RATE_LIMITED" });
    await expect(provider.generateReport(input())).rejects.toMatchObject({ code: "PROVIDER_AUTHENTICATION" });
    await expect(provider.generateReport(input())).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
  });
});

describe("GeminiClaimVerificationProvider", () => {
  it("uses an independent model request and validates the verifier schema", async () => {
    const fetcher = vi.fn().mockResolvedValue(geminiResponse({
      status: "SUPPORTED",
      reason: "E1 directly supports the proposition.",
      supportingEvidenceIds: ["E1"],
    }));
    const provider = new GeminiClaimVerificationProvider({
      apiKey: "secret",
      model: "gemini-verifier",
      timeoutMs: 10_000,
      fetch: fetcher,
    });

    const output = await provider.verify({
      claim: report().claims[0]!,
      profileSources: [],
      evidence: input().evidence,
    });

    expect(output.status).toBe("SUPPORTED");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("gemini-verifier");
  });

  it("verifies all seven claims in two bounded model requests without mixing source contexts", async () => {
    const requests = Array.from({ length: 7 }, (_, index) => ({
      claim: { ...report().claims[0]!, id: `claim-${index + 1}` }, profileSources: [], evidence: input().evidence,
    }));
    const fetcher = vi.fn().mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      const payload = JSON.parse(body.contents[0].parts[0].text);
      return geminiResponse({ results: payload.requests.map((request: { claim: { id: string } }) => ({
        claimId: request.claim.id, status: "SUPPORTED", reason: "Direct support.", supportingEvidenceIds: ["E1"],
        sectionFit: "FITS", distinctContribution: "ADDS_VALUE", purposeReason: "No section context was supplied.",
      })) });
    });
    const verifier = new GeminiClaimVerificationProvider({ apiKey: "test-key", model: "test", timeoutMs: 1_000, fetch: fetcher });
    const decisions = await verifier.verifyBatch(requests);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(decisions.map(({ claimId }) => claimId)).toEqual(requests.map(({ claim }) => claim.id));
    const sizes = fetcher.mock.calls.map(([, init]) => JSON.parse(JSON.parse(init.body).contents[0].parts[0].text).requests.length);
    expect(sizes).toEqual([5, 2]);
    for (const [, init] of fetcher.mock.calls) {
      const body = JSON.parse(init.body);
      const ids = JSON.parse(body.contents[0].parts[0].text).requests.map((r: { claim: { id: string } }) => r.claim.id);
      expect(body.generationConfig.responseJsonSchema.properties.results.items.properties.claimId.enum).toEqual(ids);
      expect(body.generationConfig.responseJsonSchema.properties.results.minItems).toBe(ids.length);
      expect(body.generationConfig.responseJsonSchema.properties.results.maxItems).toBe(ids.length);
    }
  });

  it("checks independent batches with at most two in flight and keeps claim order", async () => {
    const requests = Array.from({ length: 11 }, (_, index) => ({ claim: { ...report().claims[0]!, id: `claim-${index + 1}` }, profileSources: [], evidence: input().evidence }));
    let active = 0, maximum = 0;
    const fetcher = vi.fn().mockImplementation(async (_url, init) => {
      active += 1; maximum = Math.max(maximum, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
      const payload = JSON.parse(JSON.parse(init.body).contents[0].parts[0].text);
      return geminiResponse({ results: payload.requests.map((request: { claim: { id: string } }) => ({ claimId: request.claim.id, status: "SUPPORTED", reason: "Direct support.", supportingEvidenceIds: ["E1"], sectionFit: "FITS", distinctContribution: "ADDS_VALUE", purposeReason: "No section context." })) });
    });
    const verifier = new GeminiClaimVerificationProvider({ apiKey: "test-key", model: "test", timeoutMs: 1_000, fetch: fetcher });
    const decisions = await verifier.verifyBatch(requests);
    expect(maximum).toBe(2);
    expect(decisions.map(({ claimId }) => claimId)).toEqual(requests.map(({ claim }) => claim.id));
  });

  it.each(["missing", "duplicate", "foreign"])("rejects a %s batch claim identifier", async (problem) => {
    const result = { claimId: problem === "foreign" ? "claim-99" : "claim-1", status: "SUPPORTED", reason: "Support.", supportingEvidenceIds: ["E1"], sectionFit: "FITS", distinctContribution: "ADDS_VALUE", purposeReason: "No section context." };
    const fetcher = vi.fn().mockResolvedValue(geminiResponse({ results: problem === "missing" ? [] : problem === "duplicate" ? [result, result] : [result] }));
    const verifier = new GeminiClaimVerificationProvider({ apiKey: "test-key", model: "test", timeoutMs: 1_000, fetch: fetcher });
    await expect(verifier.verifyBatch([{ claim: report().claims[0]!, profileSources: [], evidence: input().evidence }])).rejects.toMatchObject({ code: "PROVIDER_MALFORMED_RESPONSE" });
  });

  it("rejects a grounded claim when the independent section review finds redundant content", async () => {
    const fetcher = vi.fn().mockResolvedValue(geminiResponse({ results: [{
      claimId: "claim-1", status: "SUPPORTED", reason: "The legal rule is supported.", supportingEvidenceIds: ["E1"],
      sectionFit: "DOES_NOT_FIT", distinctContribution: "REDUNDANT", purposeReason: "The precedent block only paraphrases applicable law and adds no case-specific context.",
    }] }));
    const verifier = new GeminiClaimVerificationProvider({ apiKey: "test-key", model: "test", timeoutMs: 1_000, fetch: fetcher });
    const result = await verifier.verifyBatch([{ claim: report().claims[0]!, sectionKeys: ["PRECEDENTS"], profileSources: [], evidence: input().evidence }]);
    expect(result[0]).toMatchObject({ status: "UNSUPPORTED", reason: expect.stringContaining("paraphrases") });
  });

  it("does not leak provider response bodies through safe errors", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("private-provider-body", { status: 500 }));
    const provider = new GeminiClaimVerificationProvider({
      apiKey: "secret",
      model: "gemini-verifier",
      timeoutMs: 10_000,
      fetch: fetcher,
      maxRetries: 0,
    });

    const caught = await provider.verify({
      claim: report().claims[0]!,
      profileSources: [],
      evidence: input().evidence,
    }).catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as Error).message).not.toContain("private-provider-body");
  });
});
