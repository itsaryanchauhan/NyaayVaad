import { describe, expect, it, vi } from "vitest";

import type { ReportProvider } from "@/ai/interfaces/report-provider";
import { AppError } from "@/domain/errors";
import type { ReportGenerationInput, StructuredLegalReport } from "@/domain/report";
import type { ReportClaim, ReportRepository } from "@/repositories/contracts";
import type { PreparedReportContext } from "@/services/evidence-preparation-service";
import { LegalReportService } from "@/services/legal-report-service";

const now = new Date("2026-09-26T10:00:00.000Z");

function claim(): ReportClaim {
  return {
    job: {
      id: "job-1",
      caseId: "case-1",
      userId: "user-1",
      status: "RUNNING",
      attempts: 1,
      stage: "EVIDENCE_PREPARATION",
      errorCategory: null,
      errorMessage: null,
      leaseToken: "lease-1",
      leaseExpiresAt: new Date("2026-09-26T11:00:00.000Z"),
      startedAt: now,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    attemptId: "attempt-1",
    attemptNumber: 1,
    leaseToken: "lease-1",
    researchResultId: "result-1",
    caseProfileHash: "profile-hash",
    researchKeywords: ["notice"],
    researchStatutes: [],
    caseProfile: {
      id: "profile-1",
      caseId: "case-1",
      issue: "Termination dispute",
      jurisdiction: "Delhi",
      facts: "Notice was served.",
      desiredOutcome: "Compensation",
      issueConfidence: 0.9,
      jurisdictionConfidence: 0.9,
      factsConfidence: 0.9,
      desiredOutcomeConfidence: 0.9,
      completenessScore: 0.9,
      confirmedAt: null,
      confirmedHash: null,
      createdAt: now,
      updatedAt: now,
    },
  };
}

function generatedReport(): StructuredLegalReport {
  const keys = [
    "CASE_OVERVIEW", "FACTS", "LEGAL_ISSUES", "APPLICABLE_LAW",
    "PRECEDENTS", "ANALYSIS", "NEXT_STEPS", "LIMITATIONS",
  ] as const;
  return {
    title: "Verified legal research report",
    claims: keys.filter((key) => key !== "LIMITATIONS").map((key, index) => ({
      id: `claim-${index + 1}`,
      basis: key === "NEXT_STEPS" ? "SYNTHESIS" : "LEGAL_AUTHORITY",
      text: key === "NEXT_STEPS"
        ? "Compare the reported notice against the agreement before assessing termination."
        : `The authority discusses notice: ${key}.`,
      critical: true,
      evidenceIds: ["E1"],
      profileFields: key === "NEXT_STEPS" ? ["facts"] : [],
      quote: null,
    })),
    sections: keys.map((key, index) => ({
      key,
      heading: key,
      blocks: [{
        kind: key === "LIMITATIONS" ? "BULLET" : "PARAGRAPH",
        text: key === "LIMITATIONS" ? "Evidence is limited."
          : key === "NEXT_STEPS" ? "Compare the reported notice against the agreement before assessing termination."
          : `The authority discusses notice: ${key}.`,
        claimIds: key === "LIMITATIONS" ? [] : [`claim-${index + 1}`],
      }],
    })),
    limitations: ["Evidence is limited."],
  };
}

function context(): PreparedReportContext {
  const input: ReportGenerationInput = {
    caseProfile: {
      issue: "Termination dispute",
      jurisdiction: "Delhi",
      facts: "Notice was served.",
      desiredOutcome: "Compensation",
    },
    caseProfileHash: "profile-hash",
    researchResultId: "result-1",
    researchSummary: { keywords: ["notice"], statutes: [] },
    evidence: [{
      evidenceId: "E1",
      researchEvidenceId: "evidence-1",
      chunkId: "chunk-1",
      documentId: "document-1",
      provider: "INDIAN_KANOON",
      providerDocumentId: "101",
      title: "A v B",
      court: "Supreme Court of India",
      date: "2023-01-01",
      citation: null,
      sourceUrl: "https://indiankanoon.org/doc/101/",
      content: "The authority discusses notice.",
      relevanceScore: 0.9,
      statutes: [],
    }],
  };
  return { input, snapshotHash: "snapshot-hash" };
}

function provider(outputs: StructuredLegalReport[] = [generatedReport()]): ReportProvider {
  let index = 0;
  return {
    provider: "gemini",
    model: "gemini-report",
    generateReport: vi.fn().mockImplementation(async () => ({
      report: outputs[Math.min(index++, outputs.length - 1)]!,
      usage: { inputTokens: 100, outputTokens: 50 },
    })),
  };
}

function repository() {
  return {
    complete: vi.fn().mockResolvedValue({ completed: true, reportId: "report-1", version: 1 }),
    fail: vi.fn().mockResolvedValue(true),
  } satisfies Pick<ReportRepository, "complete" | "fail">;
}

function dependencies(options: {
  claimed?: boolean;
  verificationPasses?: Array<"SUPPORTED" | "UNSUPPORTED">;
  reportProvider?: ReportProvider;
  renew?: boolean;
} = {}) {
  const currentClaim = claim();
  const passes = options.verificationPasses ?? ["SUPPORTED"];
  let passIndex = 0;
  const reports = repository();
  const reportProvider = options.reportProvider ?? provider();
  const jobs = {
    claimForRun: vi.fn().mockResolvedValue(
      options.claimed === false ? { claimed: false } : { claimed: true, claim: currentClaim },
    ),
    renewLease: vi.fn().mockResolvedValue(options.renew ?? true),
  };
  const preparation = { prepare: vi.fn().mockResolvedValue(context()) };
  const verification = {
    verify: vi.fn().mockImplementation(async () => {
      const status = passes[Math.min(passIndex++, passes.length - 1)]!;
      return {
        allSupported: status === "SUPPORTED",
        results: [{
          claimId: "claim-1",
          status,
          reason: status === "SUPPORTED" ? "Direct support." : "Too broad.",
          supportingEvidenceIds: status === "SUPPORTED" ? ["E1"] : [],
        }],
      };
    }),
  };
  return { currentClaim, reports, reportProvider, jobs, preparation, verification };
}

function makeService(parts: ReturnType<typeof dependencies>, maxRepairAttempts = 1) {
  return new LegalReportService({
    jobs: parts.jobs,
    reports: parts.reports,
    evidencePreparation: parts.preparation,
    reportProvider: parts.reportProvider,
    verification: parts.verification,
    maxRepairAttempts,
    now: () => now,
    logger: { info: vi.fn(), error: vi.fn() },
  });
}

describe("LegalReportService", () => {
  it("performs no provider work when a duplicate invocation loses the claim", async () => {
    const parts = dependencies({ claimed: false });
    await expect(makeService(parts).runJob("job-1")).resolves.toEqual({ outcome: "NOT_CLAIMED" });
    expect(parts.reportProvider.generateReport).not.toHaveBeenCalled();
    expect(parts.preparation.prepare).not.toHaveBeenCalled();
  });

  it("completes only after evidence preparation, generation, and verification", async () => {
    const parts = dependencies();
    const result = await makeService(parts).runJob("job-1");
    expect(result).toEqual({ outcome: "COMPLETED", reportId: "report-1", version: 1 });
    expect(parts.jobs.renewLease.mock.calls.map((call) => call[1])).toEqual([
      "EVIDENCE_PREPARATION",
      "GENERATION",
      "VERIFICATION",
    ]);
    expect(parts.reports.complete).toHaveBeenCalledWith(expect.objectContaining({
      snapshotHash: "snapshot-hash",
      promptVersion: "legal-report-v5",
      rendererVersion: "pdf-report-v1",
    }));
  });

  it("repairs unsupported claims once and independently reverifies", async () => {
    const parts = dependencies({ verificationPasses: ["UNSUPPORTED", "SUPPORTED"] });
    await expect(makeService(parts, 1).runJob("job-1")).resolves.toMatchObject({ outcome: "COMPLETED" });
    expect(parts.reportProvider.generateReport).toHaveBeenCalledTimes(2);
    expect(parts.verification.verify).toHaveBeenCalledTimes(2);
    const repairInput = (parts.reportProvider.generateReport as ReturnType<typeof vi.fn>).mock.calls[1]?.[0];
    expect(repairInput.repair.rejectedClaims).toEqual([{
      id: "claim-1",
      status: "UNSUPPORTED",
      reason: "Too broad.",
    }]);
    expect(repairInput.repair.originalReport).toEqual(expect.objectContaining({
      title: "Verified legal research report",
      claims: expect.arrayContaining([expect.objectContaining({ id: "claim-1" })]),
    }));
  });

  it("fails instead of publishing when unsupported claims remain after the repair limit", async () => {
    const parts = dependencies({ verificationPasses: ["UNSUPPORTED", "UNSUPPORTED"] });
    await expect(makeService(parts, 1).runJob("job-1")).resolves.toEqual({ outcome: "FAILED" });
    expect(parts.reports.complete).not.toHaveBeenCalled();
    expect(parts.reports.fail).toHaveBeenCalledWith(expect.objectContaining({
      category: "VERIFICATION_FAILED",
      message: "The retrieved judgments did not support every generated legal claim strongly enough. Review the research sources or retry after adding more relevant evidence.",
    }));
    expect(parts.reportProvider.generateReport).toHaveBeenCalledTimes(2);
  });

  it("repairs repetitive next steps even when every claim is supported", async () => {
    const repetitive = generatedReport();
    repetitive.sections.find(({ key }) => key === "NEXT_STEPS")!.blocks = [
      { ...repetitive.sections[0]!.blocks[0]! },
    ];
    repetitive.claims = repetitive.claims.filter(({ id }) => id !== "claim-7");
    const parts = dependencies({ reportProvider: provider([repetitive, generatedReport()]) });
    await expect(makeService(parts).runJob("job-1")).resolves.toMatchObject({ outcome: "COMPLETED" });
    expect(parts.reportProvider.generateReport).toHaveBeenCalledTimes(2);
    expect(parts.verification.verify).toHaveBeenCalledTimes(2);
    const repairInput = vi.mocked(parts.reportProvider.generateReport).mock.calls[1]![0];
    expect(repairInput.repair?.rejectedClaims).toEqual([]);
    expect(repairInput.repair).toMatchObject({ qualityIssues: expect.arrayContaining([
      expect.objectContaining({ sectionKey: "NEXT_STEPS" }),
    ]) });
  });

  it("does not publish repetitive but independently supported reports after repair is exhausted", async () => {
    const repetitive = generatedReport();
    repetitive.sections[2]!.blocks = [{ ...repetitive.sections[0]!.blocks[0]! }];
    repetitive.claims = repetitive.claims.filter(({ id }) => id !== "claim-3");
    const parts = dependencies({ reportProvider: provider([repetitive]) });
    await expect(makeService(parts).runJob("job-1")).resolves.toEqual({ outcome: "FAILED" });
    expect(parts.reports.complete).not.toHaveBeenCalled();
    expect(parts.reports.fail).toHaveBeenCalledWith(expect.objectContaining({
      category: "VERIFICATION_FAILED", message: expect.stringContaining("distinct"),
    }));
  });

  it("classifies provider failures without publishing a report", async () => {
    const failingProvider = provider();
    vi.mocked(failingProvider.generateReport).mockRejectedValueOnce(
      new AppError("PROVIDER_RATE_LIMITED", "Provider busy.", 429, true),
    );
    const parts = dependencies({ reportProvider: failingProvider });
    await expect(makeService(parts).runJob("job-1")).resolves.toEqual({ outcome: "FAILED" });
    expect(parts.reports.fail).toHaveBeenCalledWith(expect.objectContaining({
      category: "PROVIDER_RATE_LIMITED",
      message: "Provider busy.",
    }));
  });

  it("does not fail a newer attempt after its lease is lost", async () => {
    const parts = dependencies({ renew: false });
    await expect(makeService(parts).runJob("job-1")).resolves.toEqual({ outcome: "LEASE_LOST" });
    expect(parts.reports.fail).not.toHaveBeenCalled();
  });
});
