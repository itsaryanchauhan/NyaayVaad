import {
  CaseStatus,
  LegalDocumentIngestionStatus,
  LegalDocumentVisibility,
  ReportAttemptStatus,
  ReportBlockKind,
  ReportClaimBasis,
  ReportJobStatus,
  ReportSectionKey,
  ReportStage,
  ReportVerificationStatus,
} from "@/generated/prisma/enums";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { hashCaseProfile, type ProfileField } from "@/domain/report";
import { hashIntakeProfile, isProfileConfirmed } from "@/domain/intake-review";
import { lockOwnedCase } from "./case-lock";
import { getPrisma } from "@/lib/db/prisma";
import type {
  LegalReportView,
  ReportClaim,
  ReportJobRecord,
  ReportRepository,
  ReportStageValue,
  ReportView,
  ResetReportResult,
  StartReportResult,
} from "@/repositories/contracts";

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export class PrismaReportRepository implements ReportRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async startOwned(userId: string, caseId: string): Promise<StartReportResult> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        if (!await lockOwnedCase(transaction, userId, caseId)) return { outcome: "NOT_FOUND" as const };
        const owned = await transaction.case.findFirst({ where: { id: caseId, userId }, include: {
          profile: true, reportJob: true, researchResults: { where: { isCurrent: true }, take: 1 },
        } });
        if (!owned) return { outcome: "NOT_FOUND" as const };
        const research = owned.researchResults[0];
        if (!owned.profile || !isProfileConfirmed(owned.profile) || !research || research.evidenceCount < 1 ||
            research.caseProfileHash !== hashIntakeProfile(owned.profile)) return { outcome: "NOT_READY" as const };
        if (owned.reportJob && (owned.reportJob.status === "RUNNING" || owned.reportJob.status === "PENDING")) return { outcome: "EXISTING" as const, job: owned.reportJob };
        if (owned.status !== "RESEARCH_COMPLETE") return owned.reportJob ? { outcome: "EXISTING" as const, job: owned.reportJob } : { outcome: "NOT_READY" as const };
        const job = owned.reportJob ? await transaction.reportJob.update({ where: { id: owned.reportJob.id }, data: {
          status: "PENDING", stage: "QUEUED", leaseToken: null, leaseExpiresAt: null, startedAt: null, completedAt: null,
          errorCategory: null, errorMessage: null,
        } }) : await transaction.reportJob.create({ data: { caseId, userId } });
        return { outcome: "STARTED" as const, job };
      }, { timeout: 30_000 });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const job = await this.prisma.reportJob.findFirst({ where: { caseId, userId } });
      if (!job) throw error;
      return { outcome: "EXISTING", job };
    }
  }

  getOwned(userId: string, caseId: string): Promise<ReportJobRecord | null> {
    return this.prisma.reportJob.findFirst({ where: { userId, caseId } });
  }

  claim(input: Parameters<ReportRepository["claim"]>[0]): Promise<ReportClaim | null> {
    return this.prisma.$transaction(async (transaction) => {
      const seed = await transaction.reportJob.findFirst({ where: { id: input.jobId, status: "PENDING" }, select: { userId: true, caseId: true } });
      if (!seed || !await lockOwnedCase(transaction, seed.userId, seed.caseId)) return null;
      const pending = await transaction.reportJob.findFirst({
        where: { id: input.jobId, status: ReportJobStatus.PENDING },
        select: {
          id: true,
          caseId: true,
          attempts: true,
          case: {
            select: {
              profile: true,
              researchResults: { where: { isCurrent: true }, take: 1, select: { id: true, keywords: true, statutes: true, caseProfileHash: true, evidenceCount: true } },
            },
          },
        },
      });
      const profile = pending?.case.profile;
      const researchResult = pending?.case.researchResults[0];
      if (!pending || !profile || !isProfileConfirmed(profile) || !researchResult || researchResult.evidenceCount < 1 || researchResult.caseProfileHash !== hashIntakeProfile(profile)) return null;

      const jobUpdate = await transaction.reportJob.updateMany({
        where: { id: input.jobId, status: ReportJobStatus.PENDING },
        data: {
          status: ReportJobStatus.RUNNING,
          attempts: { increment: 1 },
          stage: ReportStage.EVIDENCE_PREPARATION,
          leaseToken: input.leaseToken,
          leaseExpiresAt: input.leaseExpiresAt,
          startedAt: input.claimedAt,
          completedAt: null,
          errorCategory: null,
          errorMessage: null,
        },
      });
      if (jobUpdate.count !== 1) return null;

      const caseUpdate = await transaction.case.updateMany({
        where: {
          id: pending.caseId,
          status: {
            in: [
              CaseStatus.RESEARCH_COMPLETE,
              CaseStatus.REPORT_FAILED,
              CaseStatus.REPORT_COMPLETE,
            ],
          },
        },
        data: { status: CaseStatus.GENERATING_REPORT },
      });
      if (caseUpdate.count !== 1) throw new Error("REPORT_CASE_STATE_CONFLICT");

      const caseProfileHash = hashCaseProfile(profile);
      const attemptNumber = pending.attempts + 1;
      const attempt = await transaction.reportAttempt.create({
        data: {
          reportJobId: input.jobId,
          researchResultId: researchResult.id,
          attemptNumber,
          provider: input.provider,
          model: input.model,
          verificationModel: input.verificationModel,
          caseProfileHash,
          startedAt: input.claimedAt,
        },
      });
      const job = await transaction.reportJob.findUniqueOrThrow({ where: { id: input.jobId } });
      return {
        job,
        attemptId: attempt.id,
        attemptNumber,
        leaseToken: input.leaseToken,
        researchResultId: researchResult.id,
        caseProfile: profile,
        caseProfileHash,
        researchKeywords: researchResult.keywords,
        researchStatutes: researchResult.statutes,
      };
    }, { timeout: 30_000 });
  }

  async renewLease(
    jobId: string,
    leaseToken: string,
    stage: ReportStageValue,
    renewedAt: Date,
    leaseExpiresAt: Date,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.reportJob.updateMany({
        where: {
          id: jobId,
          status: ReportJobStatus.RUNNING,
          leaseToken,
          leaseExpiresAt: { gt: renewedAt },
        },
        data: { stage: ReportStage[stage], leaseExpiresAt },
      });
      if (updated.count !== 1) return false;
      await transaction.reportAttempt.updateMany({
        where: { reportJobId: jobId, status: ReportAttemptStatus.RUNNING },
        data: { stage: ReportStage[stage] },
      });
      return true;
    });
  }

  resetOwned(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER" | "REGENERATE",
    resetAt: Date,
  ): Promise<ResetReportResult> {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, userId, caseId)) return { outcome: "NOT_FOUND" as const };
      const job = await transaction.reportJob.findFirst({
        where: { caseId, userId },
        include: { case: { select: { status: true, profile: true, researchResults: { where: { isCurrent: true }, take: 1 }, reports: { where: { isCurrent: true }, select: { id: true } } } } },
      });
      if (!job) return { outcome: "NOT_FOUND" };
      const currentResearch = job.case.researchResults[0];
      if (!job.case.profile || !isProfileConfirmed(job.case.profile) || !currentResearch || currentResearch.evidenceCount < 1 ||
          currentResearch.caseProfileHash !== hashIntakeProfile(job.case.profile) ||
          !["RESEARCH_COMPLETE", "GENERATING_REPORT", "REPORT_COMPLETE", "REPORT_FAILED"].includes(job.case.status)) return { outcome: "NOT_RECOVERABLE" as const };

      const retryable = mode === "RETRY" && job.status === ReportJobStatus.FAILED;
      const strandedPending = mode === "RECOVER" && job.status === ReportJobStatus.PENDING;
      const staleRunning =
        mode === "RECOVER" &&
        job.status === ReportJobStatus.RUNNING &&
        job.leaseExpiresAt !== null &&
        job.leaseExpiresAt <= resetAt;
      const regenerating =
        mode === "REGENERATE" &&
        job.status === ReportJobStatus.COMPLETED &&
        job.case.reports.length === 1 &&
        [CaseStatus.REPORT_COMPLETE, CaseStatus.RESEARCH_COMPLETE].includes(job.case.status as "REPORT_COMPLETE" | "RESEARCH_COMPLETE");
      if (!retryable && !strandedPending && !staleRunning && !regenerating) {
        return { outcome: "NOT_RECOVERABLE" };
      }

      if (staleRunning) {
        await transaction.reportAttempt.updateMany({
          where: {
            reportJobId: job.id,
            attemptNumber: job.attempts,
            status: ReportAttemptStatus.RUNNING,
          },
          data: {
            status: ReportAttemptStatus.FAILED,
            errorCategory: "LEASE_EXPIRED",
            errorMessage: "The report process stopped before completing.",
            completedAt: resetAt,
          },
        });
        await transaction.case.updateMany({
          where: { id: caseId, userId, status: CaseStatus.GENERATING_REPORT },
          data: { status: CaseStatus.REPORT_FAILED },
        });
      }

      if (!strandedPending) {
        await transaction.reportJob.update({
          where: { id: job.id },
          data: {
            status: ReportJobStatus.PENDING,
            stage: ReportStage.QUEUED,
            leaseToken: null,
            leaseExpiresAt: null,
            completedAt: null,
            errorCategory: staleRunning ? "LEASE_EXPIRED" : job.errorCategory,
            errorMessage: staleRunning
              ? "The report process stopped before completing."
              : job.errorMessage,
          },
        });
      }
      const reset = await transaction.reportJob.findFirst({ where: { id: job.id, userId } });
      return reset ? { outcome: "RESET", job: reset } : { outcome: "NOT_FOUND" };
    }, { timeout: 30_000 });
  }

  async loadEvidence(claim: ReportClaim) {
    const rows = await this.prisma.researchEvidence.findMany({
      where: {
        researchResultId: claim.researchResultId,
        researchResult: { caseId: claim.job.caseId, isCurrent: true, caseProfileHash: claim.caseProfileHash },
        chunk: {
          document: {
            visibility: "PUBLIC",
            caseLinks: { some: { caseId: claim.job.caseId } },
          },
        },
      },
      orderBy: [{ rank: "asc" }, { semanticScore: "desc" }, { id: "asc" }],
      include: { chunk: { include: { document: true } } },
    });
    return rows.map((row) => ({
      researchEvidenceId: row.id,
      rank: row.rank,
      chunkId: row.chunkId,
      documentId: row.chunk.documentId,
      provider: row.chunk.document.sourceProvider,
      providerDocumentId: row.chunk.document.providerDocumentId,
      title: row.chunk.document.title,
      court: row.chunk.document.court,
      date: row.chunk.document.decisionDate?.toISOString().slice(0, 10) ?? null,
      citation: row.chunk.document.citation,
      sourceUrl: row.chunk.document.canonicalUrl,
      content: row.chunk.content,
      relevanceScore: row.semanticScore,
      statutes: row.chunk.document.statutes,
    }));
  }

  recordEvidenceSnapshot(input: Parameters<ReportRepository["recordEvidenceSnapshot"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      const live = await transaction.reportJob.findFirst({
        where: {
          id: input.claim.job.id,
          status: ReportJobStatus.RUNNING,
          leaseToken: input.claim.leaseToken,
        },
        select: { id: true },
      });
      if (!live) return false;
      await transaction.reportAttemptEvidence.deleteMany({
        where: { reportAttemptId: input.claim.attemptId },
      });
      await transaction.reportAttemptEvidence.createMany({
        data: input.evidence.map((evidence, position) => ({
          reportAttemptId: input.claim.attemptId,
          researchEvidenceId: evidence.researchEvidenceId,
          evidenceKey: evidence.evidenceId,
          position,
          characterCount: evidence.content.length,
        })),
      });
      await transaction.reportAttempt.update({
        where: { id: input.claim.attemptId },
        data: { evidenceSnapshotHash: input.snapshotHash },
      });
      return true;
    });
  }

  complete(input: Parameters<ReportRepository["complete"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.claim.job.userId, input.claim.job.caseId)) return { completed: false };
      const current = await transaction.case.findFirst({ where: { id: input.claim.job.caseId, userId: input.claim.job.userId }, include: { profile: true, researchResults: { where: { isCurrent: true }, take: 1 } } });
      if (!current?.profile || !isProfileConfirmed(current.profile) || hashIntakeProfile(current.profile) !== input.claim.caseProfileHash ||
          current.researchResults[0]?.id !== input.claim.researchResultId || current.researchResults[0]?.caseProfileHash !== input.claim.caseProfileHash) return { completed: false };
      const updated = await transaction.reportJob.updateMany({
        where: {
          id: input.claim.job.id,
          status: ReportJobStatus.RUNNING,
          leaseToken: input.claim.leaseToken,
          leaseExpiresAt: { gt: input.completedAt },
        },
        data: {
          status: ReportJobStatus.COMPLETED,
          stage: ReportStage.COMPLETED,
          completedAt: input.completedAt,
          leaseToken: null,
          leaseExpiresAt: null,
          errorCategory: null,
          errorMessage: null,
        },
      });
      if (updated.count !== 1) return { completed: false };

      const verificationByClaim = new Map(input.verifications.map((item) => [item.claimId, item]));
      if (
        input.report.claims.some(
          (claim) => verificationByClaim.get(claim.id)?.status !== "SUPPORTED",
        )
      ) {
        throw new Error("REPORT_UNVERIFIED_CLAIM");
      }
      const evidenceRows = await transaction.reportAttemptEvidence.findMany({
        where: { reportAttemptId: input.claim.attemptId },
      });
      const evidenceByKey = new Map(evidenceRows.map((row) => [row.evidenceKey, row]));
      const versionAggregate = await transaction.legalReport.aggregate({
        where: { caseId: input.claim.job.caseId },
        _max: { version: true },
      });
      const version = (versionAggregate._max.version ?? 0) + 1;
      await transaction.legalReport.updateMany({
        where: { caseId: input.claim.job.caseId, isCurrent: true },
        data: { isCurrent: false },
      });
      const report = await transaction.legalReport.create({
        data: {
          caseId: input.claim.job.caseId,
          researchResultId: input.claim.researchResultId,
          reportAttemptId: input.claim.attemptId,
          version,
          isCurrent: true,
          title: input.report.title,
          caseProfileHash: input.claim.caseProfileHash,
          evidenceSnapshotHash: input.snapshotHash,
          promptVersion: input.promptVersion,
          rendererVersion: input.rendererVersion,
        },
      });

      const claimIds = new Map<string, string>();
      for (const claim of input.report.claims) {
        const verification = verificationByClaim.get(claim.id);
        if (!verification) throw new Error("REPORT_VERIFICATION_MISSING");
        const created = await transaction.reportClaim.create({
          data: {
            reportId: report.id,
            providerClaimId: claim.id,
            basis: ReportClaimBasis[claim.basis],
            text: claim.text,
            critical: claim.critical,
            profileFields: claim.profileFields,
            quoteText: claim.quote?.text ?? null,
            quoteEvidenceKey: claim.quote?.evidenceId ?? null,
            verificationStatus: ReportVerificationStatus.SUPPORTED,
            verificationReason: verification.reason,
          },
        });
        claimIds.set(claim.id, created.id);
        const citedKeys = [...new Set(verification.supportingEvidenceIds)];
        for (const evidenceKey of citedKeys) {
          const snapshot = evidenceByKey.get(evidenceKey);
          if (!snapshot) throw new Error("REPORT_INVALID_EVIDENCE_REFERENCE");
          await transaction.reportCitation.create({
            data: {
              claimId: created.id,
              reportAttemptId: input.claim.attemptId,
              researchEvidenceId: snapshot.researchEvidenceId,
              evidenceKey,
            },
          });
        }
      }

      for (const [sectionPosition, section] of input.report.sections.entries()) {
        const createdSection = await transaction.reportSection.create({
          data: {
            reportId: report.id,
            position: sectionPosition,
            key: ReportSectionKey[section.key],
            heading: section.heading,
          },
        });
        for (const [blockPosition, block] of section.blocks.entries()) {
          const createdBlock = await transaction.reportContentBlock.create({
            data: {
              sectionId: createdSection.id,
              position: blockPosition,
              kind: ReportBlockKind[block.kind],
              text: block.text,
            },
          });
          if (block.claimIds.length > 0) {
            await transaction.reportBlockClaim.createMany({
              data: block.claimIds.map((providerClaimId) => {
                const claimId = claimIds.get(providerClaimId);
                if (!claimId) throw new Error("REPORT_UNKNOWN_BLOCK_CLAIM");
                return { blockId: createdBlock.id, claimId };
              }),
            });
          }
        }
      }

      await transaction.reportAttempt.update({
        where: { id: input.claim.attemptId },
        data: {
          status: ReportAttemptStatus.COMPLETED,
          stage: ReportStage.COMPLETED,
          inputTokens: input.usage.inputTokens,
          outputTokens: input.usage.outputTokens,
          completedAt: input.completedAt,
        },
      });
      const caseUpdate = await transaction.case.updateMany({
        where: {
          id: input.claim.job.caseId,
          userId: input.claim.job.userId,
          status: CaseStatus.GENERATING_REPORT,
        },
        data: { status: CaseStatus.REPORT_COMPLETE },
      });
      if (caseUpdate.count !== 1) throw new Error("REPORT_CASE_STATE_CONFLICT");
      return { completed: true, reportId: report.id, version };
    // Persisting all verified claims, citations and blocks over the hosted connection
    // can exceed Prisma's five-second default; keep the whole report atomic.
    }, { timeout: 60_000 });
  }

  fail(input: Parameters<ReportRepository["fail"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.claim.job.userId, input.claim.job.caseId)) return false;
      const updated = await transaction.reportJob.updateMany({
        where: {
          id: input.claim.job.id,
          status: ReportJobStatus.RUNNING,
          leaseToken: input.claim.leaseToken,
        },
        data: {
          status: ReportJobStatus.FAILED,
          errorCategory: input.category,
          errorMessage: input.message,
          completedAt: input.failedAt,
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
      if (updated.count !== 1) return false;
      await transaction.reportAttempt.updateMany({
        where: { id: input.claim.attemptId, status: ReportAttemptStatus.RUNNING },
        data: {
          status: ReportAttemptStatus.FAILED,
          errorCategory: input.category,
          errorMessage: input.message,
          completedAt: input.failedAt,
        },
      });
      const caseUpdate = await transaction.case.updateMany({
        where: {
          id: input.claim.job.caseId,
          userId: input.claim.job.userId,
          status: CaseStatus.GENERATING_REPORT,
        },
        data: { status: CaseStatus.REPORT_FAILED },
      });
      if (caseUpdate.count !== 1) throw new Error("REPORT_CASE_STATE_CONFLICT");
      return true;
    }, { timeout: 30_000 });
  }

  async getViewOwned(
    userId: string,
    caseId: string,
    reportId?: string,
  ): Promise<ReportView | null> {
    const ownedCase = await this.prisma.case.findFirst({
      where: { id: caseId, userId },
      include: {
        reportJob: true,
        reports: {
          orderBy: { version: "desc" },
          select: { id: true, version: true, createdAt: true, isCurrent: true },
        },
      },
    });
    if (!ownedCase) return null;
    const selectedId = reportId ?? ownedCase.reports.find((report) => report.isCurrent)?.id;
    // Independent reads run together; only fetch report metadata after ownership is established.
    const [latestReport, docCount, chunkCount] = await Promise.all([
      selectedId ? this.getReportOwned(userId, caseId, selectedId) : Promise.resolve(null),
      this.prisma.legalDocument.count({
        where: {
          visibility: LegalDocumentVisibility.PUBLIC,
          ingestionStatus: LegalDocumentIngestionStatus.INGESTED,
        },
      }),
      this.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) as count
        FROM "LegalDocumentChunk" c
        INNER JOIN "LegalDocument" d ON d."id" = c."documentId"
        WHERE c."active" = true
          AND c."embedding" IS NOT NULL
          AND d."visibility" = ${LegalDocumentVisibility.PUBLIC}::"LegalDocumentVisibility"
          AND d."ingestionStatus" = ${LegalDocumentIngestionStatus.INGESTED}::"LegalDocumentIngestionStatus"
      `,
    ]);
    const chunkCountValue = Number(chunkCount[0]?.count ?? 0);

    return {
      caseStatus: ownedCase.status,
      job: ["INTAKE", "READY_FOR_RESEARCH", "RESEARCHING", "RESEARCH_COMPLETE"].includes(ownedCase.status) &&
        ownedCase.reportJob?.status !== "PENDING" && ownedCase.reportJob?.status !== "RUNNING"
        ? null : ownedCase.reportJob,
      latestReport,
      versions: ownedCase.reports,
      corpusStats: { totalDocuments: docCount, activeChunks: chunkCountValue },
    };
  }

  async getReportOwned(
    userId: string,
    caseId: string,
    reportId: string,
  ): Promise<LegalReportView | null> {
    const report = await this.prisma.legalReport.findFirst({
      where: { id: reportId, caseId, case: { userId } },
      include: {
        case: { select: { title: true, profile: true } },
        sections: {
          orderBy: { position: "asc" },
          include: {
            blocks: {
              orderBy: { position: "asc" },
              include: { claims: { include: { claim: { select: { providerClaimId: true } } } } },
            },
          },
        },
        claims: {
          orderBy: { createdAt: "asc" },
          include: {
            citations: {
              include: {
                attemptEvidence: {
                  include: {
                    researchEvidence: {
                      include: { chunk: { select: { content: true, document: { select: { id: true, sourceProvider: true, providerDocumentId: true, title: true, court: true, decisionDate: true, citation: true, canonicalUrl: true } } } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!report) return null;
    const currentProfileHash = report.case.profile
      ? hashCaseProfile(report.case.profile)
      : "";
    return {
      id: report.id,
      caseId: report.caseId,
      caseTitle: report.case.title,
      version: report.version,
      isCurrent: report.isCurrent,
      title: report.title,
      createdAt: report.createdAt,
      caseProfileHash: report.caseProfileHash,
      stale: currentProfileHash !== report.caseProfileHash,
      sections: report.sections.map((section) => ({
        key: section.key,
        heading: section.heading,
        blocks: section.blocks.map((block) => ({
          kind: block.kind,
          text: block.text,
          claimIds: block.claims.map(({ claim }) => claim.providerClaimId),
        })),
      })),
      claims: report.claims.map((claim) => ({
        id: claim.id,
        providerClaimId: claim.providerClaimId,
        basis: claim.basis,
        text: claim.text,
        critical: claim.critical,
        profileFields: claim.profileFields as ProfileField[],
        quoteText: claim.quoteText,
        verificationStatus: claim.verificationStatus,
        verificationReason: claim.verificationReason,
        citations: claim.citations.map(({ evidenceKey, attemptEvidence }) => {
          const evidence = attemptEvidence.researchEvidence;
          const document = evidence.chunk.document;
          return {
            evidenceKey,
            researchEvidenceId: evidence.id,
            chunkId: evidence.chunkId,
            documentId: document.id,
            provider: document.sourceProvider,
            providerDocumentId: document.providerDocumentId,
            title: document.title,
            court: document.court,
            date: document.decisionDate,
            citation: document.citation,
            sourceUrl: document.canonicalUrl,
            excerpt: evidence.chunk.content,
          };
        }),
      })),
    };
  }
}
