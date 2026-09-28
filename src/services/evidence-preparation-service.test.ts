import { describe, expect, it, vi } from "vitest";

import { EvidencePreparationService } from "@/services/evidence-preparation-service";
import type {
  ReportClaim,
  ReportEvidenceCandidate,
  ReportRepository,
} from "@/repositories/contracts";

const now = new Date("2026-09-26T00:00:00.000Z");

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
      leaseExpiresAt: new Date("2026-09-26T01:00:00.000Z"),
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
    researchStatutes: ["Synthetic Act"],
    caseProfile: {
      id: "profile-1",
      caseId: "case-1",
      issue: "Tenancy dispute",
      jurisdiction: "Delhi",
      facts: "A notice was served.",
      desiredOutcome: "Possession",
      issueConfidence: 0.9,
      jurisdictionConfidence: 0.9,
      factsConfidence: 0.8,
      desiredOutcomeConfidence: 0.8,
      completenessScore: 0.85,
      confirmedAt: null,
      confirmedHash: null,
      createdAt: now,
      updatedAt: now,
    },
  };
}

function candidate(
  id: string,
  documentId: string,
  rank: number,
  content = `${id} legally relevant paragraph`,
): ReportEvidenceCandidate {
  return {
    researchEvidenceId: id,
    rank,
    chunkId: `chunk-${id}`,
    documentId,
    provider: "INDIAN_KANOON",
    providerDocumentId: `provider-${documentId}`,
    title: `Decision ${documentId}`,
    court: "Supreme Court of India",
    date: "2024-01-02",
    citation: `(${rank}) SYNTHETIC ${rank}`,
    sourceUrl: `https://indiankanoon.org/doc/${rank}/`,
    content,
    relevanceScore: 1 - rank / 100,
    statutes: ["Synthetic Act"],
  };
}

function repository(rows: ReportEvidenceCandidate[]) {
  return {
    loadEvidence: vi.fn().mockResolvedValue(rows),
    recordEvidenceSnapshot: vi.fn().mockResolvedValue(true),
  } satisfies Pick<ReportRepository, "loadEvidence" | "recordEvidenceSnapshot">;
}

describe("EvidencePreparationService", () => {
  it("selects whole chunks deterministically within item and character budgets", async () => {
    const repo = repository([
      candidate("r3", "d3", 3, "33333"),
      candidate("r1", "d1", 1, "11111"),
      candidate("r2", "d2", 2, "22222"),
    ]);
    const service = new EvidencePreparationService(repo, {
      maxCharacters: 10,
      maxItems: 3,
      perDocument: 2,
    });

    const prepared = await service.prepare(claim());

    expect(prepared.input.evidence.map(({ evidenceId, researchEvidenceId }) => [evidenceId, researchEvidenceId])).toEqual([
      ["E1", "r1"],
      ["E2", "r2"],
    ]);
    expect(prepared.input.evidence.map(({ content }) => content)).toEqual(["11111", "22222"]);
  });

  it("uses a diverse first pass before adding a second chunk from one document", async () => {
    const repo = repository([
      candidate("r1", "d1", 1),
      candidate("r2", "d1", 2),
      candidate("r3", "d2", 3),
      candidate("r4", "d3", 4),
    ]);
    const service = new EvidencePreparationService(repo, {
      maxCharacters: 10_000,
      maxItems: 3,
      perDocument: 2,
    });

    const prepared = await service.prepare(claim());

    expect(prepared.input.evidence.map(({ researchEvidenceId }) => researchEvidenceId)).toEqual([
      "r1",
      "r3",
      "r4",
    ]);
  });

  it("never truncates an oversized chunk", async () => {
    const repo = repository([
      candidate("large", "d1", 1, "x".repeat(101)),
      candidate("small", "d2", 2, "usable"),
    ]);
    const service = new EvidencePreparationService(repo, {
      maxCharacters: 100,
      maxItems: 3,
      perDocument: 2,
    });

    const prepared = await service.prepare(claim());

    expect(prepared.input.evidence).toHaveLength(1);
    expect(prepared.input.evidence[0]?.content).toBe("usable");
  });

  it("enforces the per-document cap", async () => {
    const repo = repository([
      candidate("r1", "d1", 1),
      candidate("r2", "d1", 2),
      candidate("r3", "d1", 3),
    ]);
    const service = new EvidencePreparationService(repo, {
      maxCharacters: 10_000,
      maxItems: 5,
      perDocument: 2,
    });

    const prepared = await service.prepare(claim());
    expect(prepared.input.evidence.map(({ researchEvidenceId }) => researchEvidenceId)).toEqual(["r1", "r2"]);
  });

  it("rejects duplicate or untraceable evidence rather than snapshotting it", async () => {
    const duplicate = candidate("r1", "d1", 1);
    const repo = repository([duplicate, { ...duplicate, rank: 2 }]);
    const service = new EvidencePreparationService(repo, {
      maxCharacters: 10_000,
      maxItems: 5,
      perDocument: 2,
    });

    await expect(service.prepare(claim())).rejects.toThrow("duplicate");
    expect(repo.recordEvidenceSnapshot).not.toHaveBeenCalled();
  });

  it("persists the exact stable snapshot and returns the same hash for the same input", async () => {
    const rows = [candidate("r1", "d1", 1), candidate("r2", "d2", 2)];
    const repo = repository(rows);
    const service = new EvidencePreparationService(repo, {
      maxCharacters: 10_000,
      maxItems: 5,
      perDocument: 2,
    });

    const first = await service.prepare(claim());
    const second = await service.prepare(claim());

    expect(first.snapshotHash).toMatch(/^[a-f0-9]{64}$/);
    expect(second.snapshotHash).toBe(first.snapshotHash);
    expect(repo.recordEvidenceSnapshot).toHaveBeenCalledWith({
      claim: claim(),
      evidence: first.input.evidence,
      snapshotHash: first.snapshotHash,
    });
  });
});
