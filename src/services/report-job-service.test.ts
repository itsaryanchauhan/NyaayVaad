import { describe, expect, it } from "vitest";

import type {
  ReportClaim,
  ReportJobRecord,
  ReportRepository,
} from "@/repositories/contracts";
import { ReportJobService } from "@/services/report-job-service";

const now = new Date("2026-09-26T10:00:00.000Z");
const job: ReportJobRecord = {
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

function repository(overrides: Partial<ReportRepository> = {}): ReportRepository {
  return {
    startOwned: async () => ({ outcome: "STARTED", job }),
    getOwned: async () => job,
    claim: async () => null,
    renewLease: async () => false,
    resetOwned: async () => ({ outcome: "NOT_RECOVERABLE" }),
    getViewOwned: async () => null,
    getReportOwned: async () => null,
    ...overrides,
  } as ReportRepository;
}

function service(repo: ReportRepository, token = "44444444-4444-4444-8444-444444444444") {
  return new ReportJobService(
    repo,
    "gemini",
    "gemini-report",
    "gemini-verifier",
    300,
    () => now,
    () => token,
  );
}

describe("ReportJobService", () => {
  it("rejects report generation before research is complete", async () => {
    await expect(service(repository({
      startOwned: async () => ({ outcome: "NOT_READY" }),
    })).start(job.userId, job.caseId)).rejects.toMatchObject({
      code: "CASE_NOT_READY",
      status: 409,
    });
  });

  it("hides cross-user report jobs as not found", async () => {
    await expect(service(repository({
      startOwned: async () => ({ outcome: "NOT_FOUND" }),
    })).start("other-user", job.caseId)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("passes provider metadata into the atomic claim and returns its lease", async () => {
    const calls: unknown[] = [];
    const repo = repository({
      claim: async (input) => {
        calls.push(input);
        return { leaseToken: input.leaseToken } as ReportClaim;
      },
    });
    const result = await service(repo).claimForRun(job.id);
    expect(result).toEqual({ claimed: true, claim: { leaseToken: "44444444-4444-4444-8444-444444444444" } });
    expect(calls).toEqual([{
      jobId: job.id,
      leaseToken: "44444444-4444-4444-8444-444444444444",
      claimedAt: now,
      leaseExpiresAt: new Date("2026-09-26T10:05:00.000Z"),
      provider: "gemini",
      model: "gemini-report",
      verificationModel: "gemini-verifier",
    }]);
  });

  it("allows exactly one duplicate invocation to claim", async () => {
    let pending = true;
    let providerWorkClaims = 0;
    const repo = repository({
      claim: async (input) => {
        if (!pending) return null;
        pending = false;
        providerWorkClaims += 1;
        return { leaseToken: input.leaseToken } as ReportClaim;
      },
    });
    const results = await Promise.all([
      service(repo, "44444444-4444-4444-8444-000000000001").claimForRun(job.id),
      service(repo, "44444444-4444-4444-8444-000000000002").claimForRun(job.id),
    ]);
    expect(results.filter(({ claimed }) => claimed)).toHaveLength(1);
    expect(providerWorkClaims).toBe(1);
  });

  it("recovers stale running jobs and retries failed jobs through pending", async () => {
    const modes: string[] = [];
    const repo = repository({
      resetOwned: async (_userId, _caseId, mode, resetAt) => {
        modes.push(`${mode}:${resetAt.toISOString()}`);
        return { outcome: "RESET", job };
      },
    });
    await service(repo).recover(job.userId, job.caseId);
    await service(repo).retry(job.userId, job.caseId);
    expect(modes).toEqual([
      `RECOVER:${now.toISOString()}`,
      `RETRY:${now.toISOString()}`,
    ]);
  });

  it("requires explicit regeneration and uses the same pending claim path", async () => {
    const modes: string[] = [];
    const repo = repository({
      resetOwned: async (_userId, _caseId, mode) => {
        modes.push(mode);
        return { outcome: "RESET", job };
      },
    });
    await expect(service(repo).regenerate(job.userId, job.caseId)).resolves.toEqual(job);
    expect(modes).toEqual(["REGENERATE"]);
  });

  it("rejects recovery of a live job with a safe conflict", async () => {
    await expect(service(repository()).recover(job.userId, job.caseId)).rejects.toMatchObject({
      code: "REPORT_CONFLICT",
      status: 409,
    });
  });
});
