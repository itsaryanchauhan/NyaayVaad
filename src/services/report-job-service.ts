import { AppError } from "@/domain/errors";
import type {
  ReportClaim,
  ReportRepository,
  ReportStageValue,
} from "@/repositories/contracts";

export type ReportClaimForRunResult =
  | { claimed: false }
  | { claimed: true; claim: ReportClaim };

export class ReportJobService {
  constructor(
    private readonly reports: ReportRepository,
    private readonly provider: string,
    private readonly model: string,
    private readonly verificationModel: string,
    private readonly leaseSeconds: number,
    private readonly now: () => Date = () => new Date(),
    private readonly createLeaseToken: () => string = () => crypto.randomUUID(),
  ) {}

  async start(userId: string, caseId: string) {
    const result = await this.reports.startOwned(userId, caseId);
    if (result.outcome === "NOT_FOUND") throw this.notFound();
    if (result.outcome === "NOT_READY") {
      throw new AppError(
        "CASE_NOT_READY",
        "Legal research must be completed before generating a report.",
        409,
      );
    }
    return result.job;
  }

  async get(userId: string, caseId: string) {
    const job = await this.reports.getOwned(userId, caseId);
    if (!job) throw this.notFound();
    return job;
  }

  async getView(userId: string, caseId: string, reportId?: string) {
    const view = await this.reports.getViewOwned(userId, caseId, reportId);
    if (!view) throw this.notFound();
    return view;
  }

  async getReport(userId: string, caseId: string, reportId: string) {
    const report = await this.reports.getReportOwned(userId, caseId, reportId);
    if (!report) throw this.notFound();
    return report;
  }

  async claimForRun(jobId: string): Promise<ReportClaimForRunResult> {
    const claimedAt = this.now();
    const leaseExpiresAt = new Date(claimedAt.getTime() + this.leaseSeconds * 1_000);
    const claim = await this.reports.claim({
      jobId,
      leaseToken: this.createLeaseToken(),
      claimedAt,
      leaseExpiresAt,
      provider: this.provider,
      model: this.model,
      verificationModel: this.verificationModel,
    });
    return claim ? { claimed: true, claim } : { claimed: false };
  }

  renewLease(claim: ReportClaim, stage: ReportStageValue) {
    const renewedAt = this.now();
    const leaseExpiresAt = new Date(renewedAt.getTime() + this.leaseSeconds * 1_000);
    return this.reports.renewLease(
      claim.job.id,
      claim.leaseToken,
      stage,
      renewedAt,
      leaseExpiresAt,
    );
  }

  retry(userId: string, caseId: string) {
    return this.reset(userId, caseId, "RETRY");
  }

  recover(userId: string, caseId: string) {
    return this.reset(userId, caseId, "RECOVER");
  }

  regenerate(userId: string, caseId: string) {
    return this.reset(userId, caseId, "REGENERATE");
  }

  private async reset(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER" | "REGENERATE",
  ) {
    const result = await this.reports.resetOwned(userId, caseId, mode, this.now());
    if (result.outcome === "NOT_FOUND") throw this.notFound();
    if (result.outcome === "NOT_RECOVERABLE") {
      const message = mode === "RETRY"
        ? "This report job cannot be retried in its current state."
        : mode === "REGENERATE"
          ? "Only a completed report can be regenerated."
          : "This report job is active and does not need recovery.";
      throw new AppError("REPORT_CONFLICT", message, 409);
    }
    return result.job;
  }

  private notFound() {
    return new AppError("NOT_FOUND", "Report not found.", 404);
  }
}
