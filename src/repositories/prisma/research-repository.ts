import {
  CaseStatus,
  ResearchAttemptStatus,
  ResearchJobStatus,
  ResearchStage,
} from "@/generated/prisma/enums";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import type {
  ResearchClaim,
  ResearchJobRecord,
  ResearchRepository,
  ResearchStageValue,
  ResetResearchResult,
  StartResearchResult,
  ResearchView,
} from "@/repositories/contracts";
import type { ResearchPlan } from "@/domain/research";

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export class PrismaResearchRepository implements ResearchRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async startOwned(
    userId: string,
    caseId: string,
    readinessThreshold: number,
  ): Promise<StartResearchResult> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const ownedCase = await transaction.case.findFirst({
          where: { id: caseId, userId },
          include: { profile: true, researchJob: true },
        });
        if (!ownedCase) return { outcome: "NOT_FOUND" };
        if (ownedCase.researchJob) {
          return { outcome: "EXISTING", job: ownedCase.researchJob };
        }
        if (
          ownedCase.status !== CaseStatus.READY_FOR_RESEARCH ||
          !ownedCase.profile ||
          ownedCase.profile.completenessScore < readinessThreshold
        ) {
          return { outcome: "NOT_READY" };
        }
        const created = await transaction.researchJob.create({
          data: { caseId, userId },
        });
        return { outcome: "STARTED", job: created };
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await this.prisma.researchJob.findFirst({
        where: { caseId, userId },
      });
      if (!existing) throw error;
      return { outcome: "EXISTING", job: existing };
    }
  }

  getOwned(userId: string, caseId: string): Promise<ResearchJobRecord | null> {
    return this.prisma.researchJob.findFirst({ where: { caseId, userId } });
  }

  claim(
    jobId: string,
    leaseToken: string,
    claimedAt: Date,
    leaseExpiresAt: Date,
  ): Promise<ResearchClaim | null> {
    return this.prisma.$transaction(async (transaction) => {
      const pending = await transaction.researchJob.findFirst({
        where: { id: jobId, status: ResearchJobStatus.PENDING },
        select: {
          id: true,
          caseId: true,
          attempts: true,
          case: { select: { profile: true, summary: true } },
        },
      });
      if (!pending?.case.profile) return null;

      const jobUpdate = await transaction.researchJob.updateMany({
        where: { id: jobId, status: ResearchJobStatus.PENDING },
        data: {
          status: ResearchJobStatus.RUNNING,
          attempts: { increment: 1 },
          stage: ResearchStage.QUERY_GENERATION,
          leaseToken,
          leaseExpiresAt,
          startedAt: claimedAt,
          completedAt: null,
          errorCategory: null,
          errorMessage: null,
        },
      });
      if (jobUpdate.count !== 1) return null;

      const caseUpdate = await transaction.case.updateMany({
        where: {
          id: pending.caseId,
          status: { in: [CaseStatus.READY_FOR_RESEARCH, CaseStatus.RESEARCH_FAILED] },
        },
        data: { status: CaseStatus.RESEARCHING },
      });
      if (caseUpdate.count !== 1) {
        throw new Error("RESEARCH_CASE_STATE_CONFLICT");
      }

      const attemptNumber = pending.attempts + 1;
      const attempt = await transaction.researchAttempt.create({
        data: {
          researchJobId: jobId,
          attemptNumber,
          startedAt: claimedAt,
        },
      });
      const job = await transaction.researchJob.findUniqueOrThrow({
        where: { id: jobId },
      });
      return {
        job,
        attemptId: attempt.id,
        attemptNumber,
        leaseToken,
        caseProfile: pending.case.profile,
        conversationSummary: pending.case.summary?.summary ?? null,
      };
    });
  }

  async renewLease(
    jobId: string,
    leaseToken: string,
    stage: ResearchStageValue,
    renewedAt: Date,
    leaseExpiresAt: Date,
  ) {
    const result = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.researchJob.updateMany({
        where: {
          id: jobId,
          status: ResearchJobStatus.RUNNING,
          leaseToken,
          leaseExpiresAt: { gt: renewedAt },
        },
        data: { stage: ResearchStage[stage], leaseExpiresAt },
      });
      if (updated.count !== 1) return false;
      await transaction.researchAttempt.updateMany({
        where: {
          researchJobId: jobId,
          status: ResearchAttemptStatus.RUNNING,
        },
        data: { stage: ResearchStage[stage] },
      });
      return true;
    });
    return result;
  }

  resetOwned(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER",
    resetAt: Date,
  ): Promise<ResetResearchResult> {
    return this.prisma.$transaction(async (transaction) => {
      const job = await transaction.researchJob.findFirst({
        where: { caseId, userId },
      });
      if (!job) return { outcome: "NOT_FOUND" };

      const retryable = mode === "RETRY" && job.status === ResearchJobStatus.FAILED;
      const strandedPending = mode === "RECOVER" && job.status === ResearchJobStatus.PENDING;
      const staleRunning =
        mode === "RECOVER" &&
        job.status === ResearchJobStatus.RUNNING &&
        job.leaseExpiresAt !== null &&
        job.leaseExpiresAt <= resetAt;
      if (!retryable && !strandedPending && !staleRunning) {
        return { outcome: "NOT_RECOVERABLE" };
      }

      if (staleRunning) {
        await transaction.researchAttempt.updateMany({
          where: {
            researchJobId: job.id,
            attemptNumber: job.attempts,
            status: ResearchAttemptStatus.RUNNING,
          },
          data: {
            status: ResearchAttemptStatus.FAILED,
            errorCategory: "LEASE_EXPIRED",
            errorMessage: "The research process stopped before completing.",
            completedAt: resetAt,
          },
        });
        await transaction.case.updateMany({
          where: { id: caseId, userId, status: CaseStatus.RESEARCHING },
          data: { status: CaseStatus.RESEARCH_FAILED },
        });
      }

      if (!strandedPending) {
        await transaction.researchJob.updateMany({
          where: { id: job.id, userId },
          data: {
            status: ResearchJobStatus.PENDING,
            stage: ResearchStage.QUEUED,
            leaseToken: null,
            leaseExpiresAt: null,
            completedAt: null,
            errorCategory: staleRunning ? "LEASE_EXPIRED" : job.errorCategory,
            errorMessage: staleRunning
              ? "The research process stopped before completing."
              : job.errorMessage,
          },
        });
      }
      const reset = await transaction.researchJob.findFirst({
        where: { id: job.id, userId },
      });
      if (!reset) return { outcome: "NOT_FOUND" };
      return { outcome: "RESET", job: reset };
    });
  }

  async recordQueries(claim: ResearchClaim, plan: ResearchPlan) {
    return this.prisma.$transaction(async (transaction) => {
      const live = await transaction.researchJob.findFirst({
        where: {
          id: claim.job.id,
          status: ResearchJobStatus.RUNNING,
          leaseToken: claim.leaseToken,
        },
        select: { id: true },
      });
      if (!live) throw new Error("RESEARCH_LEASE_LOST");
      await transaction.researchAttempt.updateMany({
        where: {
          id: claim.attemptId,
          researchJobId: claim.job.id,
          status: ResearchAttemptStatus.RUNNING,
        },
        data: { keywords: plan.keywords, statutes: plan.statutes },
      });
      await transaction.researchQuery.createMany({
        data: plan.queries.map((query, position) => ({
          researchAttemptId: claim.attemptId,
          position,
          query: query.query,
          purpose: query.purpose,
        })),
        skipDuplicates: true,
      });
      return transaction.researchQuery.findMany({
        where: { researchAttemptId: claim.attemptId },
        orderBy: { position: "asc" },
      });
    });
  }

  async complete(input: Parameters<ResearchRepository["complete"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.researchJob.updateMany({
        where: {
          id: input.claim.job.id,
          status: ResearchJobStatus.RUNNING,
          leaseToken: input.claim.leaseToken,
          leaseExpiresAt: { gt: input.completedAt },
        },
        data: {
          status: ResearchJobStatus.COMPLETED,
          stage: ResearchStage.COMPLETED,
          completedAt: input.completedAt,
          leaseToken: null,
          leaseExpiresAt: null,
          errorCategory: null,
          errorMessage: null,
        },
      });
      if (updated.count !== 1) return false;

      await transaction.researchAttempt.updateMany({
        where: {
          id: input.claim.attemptId,
          researchJobId: input.claim.job.id,
          status: ResearchAttemptStatus.RUNNING,
        },
        data: {
          status: ResearchAttemptStatus.COMPLETED,
          stage: ResearchStage.COMPLETED,
          completedAt: input.completedAt,
        },
      });
      const caseUpdate = await transaction.case.updateMany({
        where: {
          id: input.claim.job.caseId,
          userId: input.claim.job.userId,
          status: CaseStatus.RESEARCHING,
        },
        data: { status: CaseStatus.RESEARCH_COMPLETE },
      });
      if (caseUpdate.count !== 1) throw new Error("RESEARCH_CASE_STATE_CONFLICT");
      const result = await transaction.researchResult.upsert({
        where: { researchJobId: input.claim.job.id },
        create: {
          researchJobId: input.claim.job.id,
          caseId: input.claim.job.caseId,
          queryCount: input.queryCount,
          candidateDocumentCount: input.candidateDocumentCount,
          selectedDocumentCount: input.selectedDocumentCount,
          evidenceCount: input.evidence.length,
          keywords: input.keywords,
          statutes: input.statutes,
          completedAt: input.completedAt,
        },
        update: {
          queryCount: input.queryCount,
          candidateDocumentCount: input.candidateDocumentCount,
          selectedDocumentCount: input.selectedDocumentCount,
          evidenceCount: input.evidence.length,
          keywords: input.keywords,
          statutes: input.statutes,
          completedAt: input.completedAt,
        },
      });
      await transaction.researchEvidence.deleteMany({
        where: { researchResultId: result.id },
      });
      if (input.evidence.length > 0) {
        await transaction.researchEvidence.createMany({
          data: input.evidence.map((evidence, index) => ({
            researchResultId: result.id,
            chunkId: evidence.chunkId,
            rank: index + 1,
            semanticScore: evidence.semanticScore,
          })),
        });
      }
      return true;
    });
  }

  async fail(input: Parameters<ResearchRepository["fail"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.researchJob.updateMany({
        where: {
          id: input.claim.job.id,
          status: ResearchJobStatus.RUNNING,
          leaseToken: input.claim.leaseToken,
        },
        data: {
          status: ResearchJobStatus.FAILED,
          errorCategory: input.category,
          errorMessage: input.message,
          completedAt: input.failedAt,
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
      if (updated.count !== 1) return false;
      await transaction.researchAttempt.updateMany({
        where: {
          id: input.claim.attemptId,
          researchJobId: input.claim.job.id,
          status: ResearchAttemptStatus.RUNNING,
        },
        data: {
          status: ResearchAttemptStatus.FAILED,
          errorCategory: input.category,
          errorMessage: input.message,
          completedAt: input.failedAt,
        },
      });
      const caseUpdate = await transaction.case.updateMany({
        where: {
          id: input.claim.job.caseId,
          userId: input.claim.job.userId,
          status: CaseStatus.RESEARCHING,
        },
        data: { status: CaseStatus.RESEARCH_FAILED },
      });
      if (caseUpdate.count !== 1) throw new Error("RESEARCH_CASE_STATE_CONFLICT");
      return true;
    });
  }

  async getViewOwned(userId: string, caseId: string): Promise<ResearchView | null> {
    const job = await this.prisma.researchJob.findFirst({
      where: { userId, caseId },
      include: {
        attemptHistory: {
          orderBy: { attemptNumber: "desc" },
          take: 1,
          include: { queries: { orderBy: { position: "asc" } } },
        },
        result: {
          include: {
            evidence: {
              orderBy: { rank: "asc" },
              where: {
                chunk: {
                  document: { caseLinks: { some: { caseId } } },
                },
              },
              include: { chunk: { include: { document: true } } },
            },
          },
        },
      },
    });
    if (!job) return null;
    const documents = new Map<string, NonNullable<ResearchView["result"]>["documents"][number]>();
    for (const evidence of job.result?.evidence ?? []) {
      const document = evidence.chunk.document;
      const current = documents.get(document.id);
      if (!current || evidence.semanticScore > current.bestScore) {
        documents.set(document.id, {
          documentId: document.id,
          title: document.title,
          citation: document.citation,
          court: document.court,
          decisionDate: document.decisionDate,
          canonicalUrl: document.canonicalUrl,
          sourceProvider: document.sourceProvider,
          providerDocumentId: document.providerDocumentId,
          bestScore: evidence.semanticScore,
        });
      }
    }
    return {
      job,
      queries: job.attemptHistory[0]?.queries ?? [],
      result: job.result
        ? {
            queryCount: job.result.queryCount,
            candidateDocumentCount: job.result.candidateDocumentCount,
            selectedDocumentCount: job.result.selectedDocumentCount,
            evidenceCount: job.result.evidenceCount,
            keywords: job.result.keywords,
            statutes: job.result.statutes,
            completedAt: job.result.completedAt,
            documents: [...documents.values()],
          }
        : null,
    };
  }
}
