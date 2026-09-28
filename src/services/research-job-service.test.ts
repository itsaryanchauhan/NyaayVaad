import { describe, expect, it } from "vitest";

import type {
  ResearchClaim,
  ResearchJobRecord,
  ResearchRepository,
} from "@/repositories/contracts";
import { ResearchJobService } from "@/services/research-job-service";

const now = new Date("2026-09-25T10:00:00.000Z");
const job: ResearchJobRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  caseId: "22222222-2222-4222-8222-222222222222",
  userId: "33333333-3333-4333-8333-333333333333",
  status: "PENDING",
  attempts: 0,
  stage: "QUEUED",
  errorCategory: null,
  errorMessage: null,
  leaseToken: null,
  leaseExpiresAt: null,
  startedAt: null,
  completedAt: null,
  createdAt: now,
  updatedAt: now,
};

const caseProfile: ResearchClaim["caseProfile"] = {
  id: "66666666-6666-4666-8666-666666666666",
  caseId: job.caseId,
  issue: "Wrongful termination",
  issueConfidence: 0.9,
  jurisdiction: "Delhi",
  jurisdictionConfidence: 0.9,
  facts: "The employee was dismissed without a hearing.",
  factsConfidence: 0.9,
  desiredOutcome: "Compensation",
  desiredOutcomeConfidence: 0.9,
  completenessScore: 0.9,
  confirmedAt: null,
  confirmedHash: null,
  createdAt: now,
  updatedAt: now,
};

function repository(overrides: Partial<ResearchRepository> = {}): ResearchRepository {
  return {
    startOwned: async () => ({ outcome: "STARTED", job }),
    getOwned: async () => null,
    claim: async () => null,
    renewLease: async () => false,
    resetOwned: async () => ({ outcome: "NOT_RECOVERABLE" }),
    ...overrides,
  } as ResearchRepository;
}

describe("ResearchJobService", () => {
  it("rejects research before the owned case is ready", async () => {
    const service = new ResearchJobService(
      repository({ startOwned: async () => ({ outcome: "NOT_READY" }) }),
      0.8,
      300,
      () => now,
      () => "44444444-4444-4444-8444-444444444444",
    );

    await expect(service.start(job.userId, job.caseId)).rejects.toMatchObject({
      code: "CASE_NOT_READY",
      status: 409,
    });
  });

  it("hides a cross-user case as not found", async () => {
    const service = new ResearchJobService(
      repository({ startOwned: async () => ({ outcome: "NOT_FOUND" }) }),
      0.8,
      300,
      () => now,
      () => "44444444-4444-4444-8444-444444444444",
    );

    await expect(service.start("other-user", job.caseId)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("allows exactly one duplicate invocation to claim a pending job", async () => {
    let pending = true;
    const claims: string[] = [];
    const repo = repository({
      claim: async (_jobId, leaseToken, _claimedAt, leaseExpiresAt) => {
        if (!pending) return null;
        pending = false;
        claims.push(leaseToken);
        return {
          job: { ...job, status: "RUNNING", attempts: 1, leaseToken, leaseExpiresAt },
          attemptId: "55555555-5555-4555-8555-555555555555",
          attemptNumber: 1,
          leaseToken,
          caseProfile,
          conversationSummary: null,
        } satisfies ResearchClaim;
      },
    });
    let tokenIndex = 0;
    const service = new ResearchJobService(
      repo,
      0.8,
      300,
      () => now,
      () => `44444444-4444-4444-8444-${String(++tokenIndex).padStart(12, "0")}`,
    );

    const results = await Promise.all([
      service.claimForRun(job.id),
      service.claimForRun(job.id),
    ]);

    expect(results.filter((result) => result.claimed)).toHaveLength(1);
    expect(claims).toHaveLength(1);
  });

  it("recovers an expired running lease to pending without claiming directly", async () => {
    const recovered = { ...job, status: "PENDING" as const, attempts: 1 };
    const modes: string[] = [];
    const service = new ResearchJobService(
      repository({
        resetOwned: async (_userId, _caseId, mode, resetAt) => {
          modes.push(`${mode}:${resetAt.toISOString()}`);
          return { outcome: "RESET", job: recovered };
        },
      }),
      0.8,
      300,
      () => now,
      () => "44444444-4444-4444-8444-444444444444",
    );

    await expect(service.recover(job.userId, job.caseId)).resolves.toEqual(recovered);
    expect(modes).toEqual([`RECOVER:${now.toISOString()}`]);
  });

  it("retries a failed job by resetting it to pending", async () => {
    const reset = { ...job, status: "PENDING" as const, attempts: 2 };
    const service = new ResearchJobService(
      repository({ resetOwned: async () => ({ outcome: "RESET", job: reset }) }),
      0.8,
      300,
      () => now,
      () => "44444444-4444-4444-8444-444444444444",
    );

    await expect(service.retry(job.userId, job.caseId)).resolves.toEqual(reset);
  });

  it("rejects recovery while a running lease is still live", async () => {
    const service = new ResearchJobService(
      repository({ resetOwned: async () => ({ outcome: "NOT_RECOVERABLE" }) }),
      0.8,
      300,
      () => now,
      () => "44444444-4444-4444-8444-444444444444",
    );

    await expect(service.recover(job.userId, job.caseId)).rejects.toMatchObject({
      code: "RESEARCH_CONFLICT",
      status: 409,
    });
  });

  it("can re-trigger an existing pending job when the original after callback never ran", async () => {
    let claimed = false;
    const service = new ResearchJobService(
      repository({
        startOwned: async () => ({ outcome: "EXISTING", job }),
        claim: async (_jobId, leaseToken, _claimedAt, leaseExpiresAt) => {
          claimed = true;
          return {
            job: { ...job, status: "RUNNING", attempts: 1, leaseToken, leaseExpiresAt },
            attemptId: "55555555-5555-4555-8555-555555555555",
            attemptNumber: 1,
            leaseToken,
            caseProfile,
            conversationSummary: null,
          };
        },
      }),
      0.8,
      300,
      () => now,
      () => "44444444-4444-4444-8444-444444444444",
    );

    await expect(service.start(job.userId, job.caseId)).resolves.toEqual(job);
    await expect(service.claimForRun(job.id)).resolves.toMatchObject({ claimed: true });
    expect(claimed).toBe(true);
  });
});
