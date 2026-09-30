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

function report(): StructuredLegalReport {
  return {
    title: "Legal research report",
    claims: [{
      id: "claim-1",
      basis: "LEGAL_AUTHORITY",
      text: "The authority discusses notice.",
      critical: true,
      evidenceIds: ["E1"],
      profileFields: [],
      quote: null,
    }],
    sections: sections.map((key) => ({
      key,
      heading: key.replaceAll("_", " "),
      blocks: [{
        kind: key === "LIMITATIONS" ? "BULLET" : "PARAGRAPH",
        text: key === "LIMITATIONS" ? "Evidence is limited." : "The authority discusses notice.",
        claimIds: key === "LIMITATIONS" ? [] : ["claim-1"],
      }],
    })),
    limitations: ["Evidence is limited."],
  };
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

  it("preserves valid claim identifiers so repair attempts can target the same claims", async () => {
    const repaired = report();
    repaired.claims[0]!.id = "claim-7";
    for (const section of repaired.sections.slice(0, -1)) {
      section.blocks[0]!.claimIds = ["claim-7"];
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
