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
import { hashIntakeProfile, isProfileConfirmed, isReadyForReview } from "@/domain/intake-review";
import { lockOwnedCase } from "./case-lock";
import type { ResearchPlan } from "@/domain/research";

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export class PrismaResearchRepository implements ResearchRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async startOwned(userId: string, caseId: string, readinessThreshold: number): Promise<StartResearchResult> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        if (!await lockOwnedCase(transaction, userId, caseId)) return { outcome: "NOT_FOUND" as const };
        const owned = await transaction.case.findFirst({
          where: { id: caseId, userId },
          include: { profile: true, researchJob: true, researchResults: { where: { isCurrent: true }, take: 1 } },
        });
        if (!owned) return { outcome: "NOT_FOUND" as const };
        if (!owned.profile || !isReadyForReview(owned.profile, readinessThreshold) || !isProfileConfirmed(owned.profile)) return { outcome: "NOT_READY" as const };
        const existing = owned.researchJob;
        if (existing && (existing.status === "RUNNING" || existing.status === "PENDING") &&
            (owned.status === "READY_FOR_RESEARCH" || owned.status === "RESEARCHING")) return { outcome: "EXISTING" as const, job: existing };
        const current = owned.researchResults[0];
        if (existing && current?.caseProfileHash === hashIntakeProfile(owned.profile)) return { outcome: "EXISTING" as const, job: existing };
        if (owned.status !== CaseStatus.READY_FOR_RESEARCH) return { outcome: "NOT_READY" as const };
        const job = existing ? await transaction.researchJob.update({
          where: { id: existing.id }, data: { status: "PENDING", stage: "QUEUED", leaseToken: null, leaseExpiresAt: null,
            startedAt: null, completedAt: null, errorCategory: null, errorMessage: null },
        }) : await transaction.researchJob.create({ data: { caseId, userId } });
        return { outcome: "STARTED" as const, job };
      }, { timeout: 30_000 });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await this.prisma.researchJob.findFirst({ where: { caseId, userId } });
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
      const seed = await transaction.researchJob.findFirst({ where: { id: jobId, status: "PENDING" }, select: { caseId: true, userId: true } });
      if (!seed || !await lockOwnedCase(transaction, seed.userId, seed.caseId)) return null;
      const pending = await transaction.researchJob.findFirst({
        where: { id: jobId, status: ResearchJobStatus.PENDING },
        select: {
          id: true,
          caseId: true,
          attempts: true,
          case: { select: { profile: true, summary: true } },
        },
      });
      if (!pending?.case.profile || !isProfileConfirmed(pending.case.profile)) return null;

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
    }, { timeout: 30_000 });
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
    }, { timeout: 30_000 });
    return result;
  }

  resetOwned(
    userId: string,
    caseId: string,
    mode: "RETRY" | "RECOVER",
    resetAt: Date,
  ): Promise<ResetResearchResult> {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, userId, caseId)) return { outcome: "NOT_FOUND" as const };
      const owned = await transaction.case.findFirst({ where: { id: caseId, userId }, include: { profile: true } });
      if (!owned?.profile || !isProfileConfirmed(owned.profile) || !["READY_FOR_RESEARCH", "RESEARCH_FAILED", "RESEARCHING"].includes(owned.status)) return { outcome: "NOT_RECOVERABLE" as const };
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
    }, { timeout: 30_000 });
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
    }, { timeout: 30_000 });
  }

  async complete(input: Parameters<ResearchRepository["complete"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.claim.job.userId, input.claim.job.caseId)) return false;
      const profile = await transaction.caseProfile.findUnique({ where: { caseId: input.claim.job.caseId } });
      const profileHash = hashIntakeProfile(input.claim.caseProfile);
      if (!profile || hashIntakeProfile(profile) !== profileHash || !isProfileConfirmed(profile)) return false;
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
      await transaction.researchResult.updateMany({ where: { caseId: input.claim.job.caseId, isCurrent: true }, data: { isCurrent: false } });
      const result = await transaction.researchResult.create({
        data: {
          researchJobId: input.claim.job.id, caseId: input.claim.job.caseId,
          researchAttemptId: input.claim.attemptId, caseProfileHash: profileHash, isCurrent: true,
          queryCount: input.queryCount, candidateDocumentCount: input.candidateDocumentCount,
          selectedDocumentCount: input.selectedDocumentCount, evidenceCount: input.evidence.length,
          keywords: input.keywords, statutes: input.statutes, completedAt: input.completedAt,
        },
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
    }, { timeout: 30_000 });
  }

  async fail(input: Parameters<ResearchRepository["fail"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.claim.job.userId, input.claim.job.caseId)) return false;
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
    }, { timeout: 30_000 });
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
        case: { select: { profile: true, status: true } },
        results: {
          where: { isCurrent: true }, take: 1,
          include: {
            evidence: {
              orderBy: { rank: "asc" },
              where: {
                chunk: {
                  document: { caseLinks: { some: { caseId } } },
                },
              },
              select: { semanticScore: true, chunk: { select: { document: { select: { id: true, title: true, citation: true, court: true, decisionDate: true, canonicalUrl: true, sourceProvider: true, providerDocumentId: true } } } } },
            },
          },
        },
      },
    });
    if (!job) return null;
    const candidate = job.results[0];
    const result = candidate && job.case.profile && candidate.caseProfileHash === hashIntakeProfile(job.case.profile) ? candidate : null;
    if (!result && ["INTAKE", "READY_FOR_RESEARCH"].includes(job.case.status) &&
        job.status !== "RUNNING" && job.status !== "PENDING") return null;
    const documents = new Map<string, NonNullable<ResearchView["result"]>["documents"][number]>();
    for (const evidence of result?.evidence ?? []) {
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
      job: {
        id: job.id, caseId: job.caseId, userId: job.userId,
        status: job.status, attempts: job.attempts, stage: job.stage,
        errorCategory: job.errorCategory, errorMessage: job.errorMessage,
        leaseToken: job.leaseToken, leaseExpiresAt: job.leaseExpiresAt,
        startedAt: job.startedAt, completedAt: job.completedAt,
        createdAt: job.createdAt, updatedAt: job.updatedAt,
      },
      queries: job.attemptHistory[0]?.queries ?? [],
      result: result
        ? {
            queryCount: result.queryCount,
            candidateDocumentCount: result.candidateDocumentCount,
            selectedDocumentCount: result.selectedDocumentCount,
            evidenceCount: result.evidenceCount,
            keywords: result.keywords,
            statutes: result.statutes,
            completedAt: result.completedAt,
            documents: [...documents.values()],
          }
        : null,
    };
  }
}
