import { AppError } from "@/domain/errors";
import type {
  ResearchClaim,
  ResearchRepository,
  ResearchStageValue,
} from "@/repositories/contracts";

export type ClaimForRunResult =
  | { claimed: false }
  | { claimed: true; claim: ResearchClaim };

export class ResearchJobService {
  constructor(
    private readonly research: ResearchRepository,
    private readonly readinessThreshold: number,
    private readonly leaseSeconds: number,
    private readonly now: () => Date = () => new Date(),
    private readonly createLeaseToken: () => string = () => crypto.randomUUID(),
  ) {}

  async start(userId: string, caseId: string) {
    const result = await this.research.startOwned(
      userId,
      caseId,
      this.readinessThreshold,
    );
    if (result.outcome === "NOT_FOUND") throw this.notFound();
    if (result.outcome === "NOT_READY") {
      throw new AppError(
        "CASE_NOT_READY",
        "This case profile is not ready for legal research.",
        409,
      );
    }
    return result.job;
  }

  async get(userId: string, caseId: string) {
    const job = await this.research.getOwned(userId, caseId);
    if (!job) throw this.notFound();
    return job;
  }

  getView(userId: string, caseId: string) {
    return this.research.getViewOwned(userId, caseId);
  }

  async claimForRun(jobId: string): Promise<ClaimForRunResult> {
    const claimedAt = this.now();
    const leaseExpiresAt = new Date(
      claimedAt.getTime() + this.leaseSeconds * 1_000,
    );
    const claim = await this.research.claim(
      jobId,
      this.createLeaseToken(),
      claimedAt,
      leaseExpiresAt,
    );
    return claim ? { claimed: true, claim } : { claimed: false };
  }

  renewLease(claim: ResearchClaim, stage: ResearchStageValue) {
    const renewedAt = this.now();
    const expiresAt = new Date(renewedAt.getTime() + this.leaseSeconds * 1_000);
    return this.research.renewLease(
      claim.job.id,
      claim.leaseToken,
      stage,
      renewedAt,
      expiresAt,
    );
  }

  retry(userId: string, caseId: string) {
    return this.reset(userId, caseId, "RETRY");
  }

  recover(userId: string, caseId: string) {
    return this.reset(userId, caseId, "RECOVER");
  }

  private async reset(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER",
  ) {
    const result = await this.research.resetOwned(userId, caseId, mode, this.now());
    if (result.outcome === "NOT_FOUND") throw this.notFound();
    if (result.outcome === "NOT_RECOVERABLE") {
      throw new AppError(
        "RESEARCH_CONFLICT",
        mode === "RETRY"
          ? "This research job cannot be retried in its current state."
          : "This research job is active and does not need recovery.",
        409,
      );
    }
    return result.job;
  }

  private notFound() {
    return new AppError("NOT_FOUND", "Research job not found.", 404);
  }
}
