import type { ReportProvider } from "@/ai/interfaces/report-provider";
import { REPORT_PROMPT_VERSION } from "@/ai/prompts/legal-report";
import { AppError } from "@/domain/errors";
import { reportQualityIssues } from "@/domain/report-quality";
import { structuredLegalReportSchema, type ProviderUsage } from "@/domain/report";
import {
  reportLogger,
  type ReportLogger,
} from "@/lib/observability/report-logger";
import type {
  ReportClaim,
  ReportRepository,
  ReportStageValue,
} from "@/repositories/contracts";
import type { ClaimVerificationService } from "@/services/claim-verification-service";
import type { EvidencePreparationService } from "@/services/evidence-preparation-service";
import type { ReportJobService } from "@/services/report-job-service";

export const PDF_RENDERER_VERSION = "pdf-report-v1";

interface LegalReportDependencies {
  jobs: Pick<ReportJobService, "claimForRun" | "renewLease">;
  reports: Pick<ReportRepository, "complete" | "fail">;
  evidencePreparation: Pick<EvidencePreparationService, "prepare">;
  reportProvider: ReportProvider;
  verification: Pick<ClaimVerificationService, "verify">;
  maxRepairAttempts: number;
  logger?: ReportLogger;
  now?: () => Date;
}

export type RunReportResult =
  | { outcome: "NOT_CLAIMED" | "LEASE_LOST" | "FAILED" }
  | { outcome: "COMPLETED"; reportId: string; version: number };

function addUsage(left: ProviderUsage, right: ProviderUsage): ProviderUsage {
  return {
    inputTokens:
      left.inputTokens === null && right.inputTokens === null
        ? null
        : (left.inputTokens ?? 0) + (right.inputTokens ?? 0),
    outputTokens:
      left.outputTokens === null && right.outputTokens === null
        ? null
        : (left.outputTokens ?? 0) + (right.outputTokens ?? 0),
  };
}

function errorDetails(error: unknown) {
  if (error instanceof AppError) return { category: error.code, message: error.message };
  return { category: "INTERNAL_ERROR", message: "The legal report could not be completed." };
}

export class LegalReportService {
  private readonly logger: ReportLogger;
  private readonly now: () => Date;

  constructor(private readonly dependencies: LegalReportDependencies) {
    this.logger = dependencies.logger ?? reportLogger;
    this.now = dependencies.now ?? (() => new Date());
  }

  async runJob(jobId: string): Promise<RunReportResult> {
    const started = this.now();
    const claimed = await this.dependencies.jobs.claimForRun(jobId);
    if (!claimed.claimed) return { outcome: "NOT_CLAIMED" };
    const { claim } = claimed;
    this.log(claim, "EVIDENCE_PREPARATION", "started", started);

    try {
      if (!(await this.renew(claim, "EVIDENCE_PREPARATION"))) {
        return { outcome: "LEASE_LOST" };
      }
      const prepared = await this.dependencies.evidencePreparation.prepare(claim);

      if (!(await this.renew(claim, "GENERATION"))) {
        return { outcome: "LEASE_LOST" };
      }
      let generation = await this.dependencies.reportProvider.generateReport(prepared.input);
      generation = {
        ...generation,
        report: structuredLegalReportSchema.parse(generation.report),
      };
      let usage = generation.usage;

      if (!(await this.renew(claim, "VERIFICATION"))) {
        return { outcome: "LEASE_LOST" };
      }
      let verification = await this.dependencies.verification.verify({
        report: generation.report,
        caseProfile: prepared.input.caseProfile,
        evidence: prepared.input.evidence,
      });

      let qualityIssues = reportQualityIssues(generation.report);
      let repairs = 0;
      while ((!verification.allSupported || qualityIssues.length > 0) && repairs < this.dependencies.maxRepairAttempts) {
        const rejectedClaims = verification.results
          .filter(({ status }) => status !== "SUPPORTED")
          .map(({ claimId: id, status, reason }) => ({ id, status, reason }));
        const rejectedCriticalIds = new Set(
          generation.report.claims
            .filter((item) => item.critical && rejectedClaims.some(({ id }) => id === item.id))
            .map(({ id }) => id),
        );
        repairs += 1;
        if (!(await this.renew(claim, "REPAIR"))) return { outcome: "LEASE_LOST" };
        const repairedOutput = await this.dependencies.reportProvider.generateReport({
          ...prepared.input,
          repair: {
            rejectedClaims,
            originalReport: generation.report,
            qualityIssues,
          },
        });
        const repaired = {
          ...repairedOutput,
          report: structuredLegalReportSchema.parse(repairedOutput.report),
        };
        if (
          [...rejectedCriticalIds].some(
            (id) => !repaired.report.claims.some((item) => item.id === id),
          )
        ) {
          throw new AppError(
            "VERIFICATION_FAILED",
            "A critical unsupported claim could not be repaired.",
            422,
          );
        }
        generation = repaired;
        qualityIssues = reportQualityIssues(generation.report);
        usage = addUsage(usage, repaired.usage);
        if (!(await this.renew(claim, "VERIFICATION"))) return { outcome: "LEASE_LOST" };
        verification = await this.dependencies.verification.verify({
          report: generation.report,
          caseProfile: prepared.input.caseProfile,
          evidence: prepared.input.evidence,
        });
      }

      if (!verification.allSupported) {
        throw new AppError(
          "VERIFICATION_FAILED",
          "The retrieved judgments did not support every generated legal claim strongly enough. Review the research sources or retry after adding more relevant evidence.",
          422,
        );
      }
      if (qualityIssues.length > 0) {
        throw new AppError(
          "VERIFICATION_FAILED",
          "The report could not provide distinct sections and evidence-grounded prospective next steps. Review the research evidence or retry with more relevant material.",
          422,
        );
      }
      const completed = await this.dependencies.reports.complete({
        claim,
        report: generation.report,
        verifications: verification.results,
        snapshotHash: prepared.snapshotHash,
        usage,
        promptVersion: REPORT_PROMPT_VERSION,
        rendererVersion: PDF_RENDERER_VERSION,
        completedAt: this.now(),
      });
      if (!completed.completed || !completed.reportId || !completed.version) {
        return { outcome: "LEASE_LOST" };
      }
      this.log(claim, "COMPLETED", "completed", started, {
        reportVersion: completed.version,
        claimCount: generation.report.claims.length,
        evidenceCount: prepared.input.evidence.length,
        supportedClaimCount: verification.results.length,
        failedVerificationCount: 0,
      });
      return {
        outcome: "COMPLETED",
        reportId: completed.reportId,
        version: completed.version,
      };
    } catch (error) {
      if (error instanceof AppError && error.code === "REPORT_LEASE_LOST") {
        return { outcome: "LEASE_LOST" };
      }
      const details = errorDetails(error);
      await this.dependencies.reports.fail({
        claim,
        ...details,
        failedAt: this.now(),
      });
      this.log(claim, claim.job.stage, "failed", started);
      return { outcome: "FAILED" };
    }
  }

  private renew(claim: ReportClaim, stage: ReportStageValue) {
    return this.dependencies.jobs.renewLease(claim, stage);
  }

  private log(
    claim: ReportClaim,
    stage: string,
    outcome: string,
    started: Date,
    fields: Partial<Parameters<ReportLogger["info"]>[0]> = {},
  ) {
    this.logger[outcome === "failed" ? "error" : "info"]({
      reportJobId: claim.job.id,
      reportAttemptId: claim.attemptId,
      caseId: claim.job.caseId,
      stage,
      provider: this.dependencies.reportProvider.provider,
      model: this.dependencies.reportProvider.model,
      durationMs: this.now().getTime() - started.getTime(),
      attemptNumber: claim.attemptNumber,
      outcome,
      ...fields,
    });
  }
}
