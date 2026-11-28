import {
  LegalDocumentIngestionStatus,
  LegalDocumentVisibility,
  LegalProceedingStatus,
  LegalSourceProvider,
} from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import { AppError } from "@/domain/errors";
import { mergeCanonicalMetadata } from "@/legal/documents/canonical-document";
import { getPrisma } from "@/lib/db/prisma";
import { lockOwnedCase } from "@/repositories/prisma/case-lock";
import type {
  LegalDocumentRecord,
  LegalDocumentRepository,
} from "@/repositories/contracts";

export class PrismaLegalDocumentRepository implements LegalDocumentRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async upsertCorpusDocumentMetadata(
    input: Parameters<LegalDocumentRepository["upsertCorpusDocumentMetadata"]>[0],
  ): Promise<LegalDocumentRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.legalDocument.upsert({
        where: {
          sourceProvider_providerDocumentId: {
            sourceProvider: LegalSourceProvider[input.sourceProvider],
            providerDocumentId: input.providerDocumentId,
          },
        },
        create: {
          sourceProvider: LegalSourceProvider[input.sourceProvider],
          providerDocumentId: input.providerDocumentId,
          canonicalUrl: input.canonicalUrl,
          title: input.title,
          court: input.court,
          decisionDate: input.decisionDate,
          citation: input.citation,
          caseNumber: input.caseNumber,
          judges: input.judges,
          statutes: input.statutes,
          visibility: LegalDocumentVisibility[input.visibility],
          proceedingStatus: LegalProceedingStatus[input.proceedingStatus],
        },
        update: {},
      });
      const merged = mergeCanonicalMetadata(existing, input);
      return transaction.legalDocument.update({
        where: { id: existing.id },
        data: {
          canonicalUrl: input.canonicalUrl,
          title: merged.title,
          court: merged.court,
          decisionDate: merged.decisionDate,
          citation: merged.citation,
          caseNumber: merged.caseNumber,
          visibility: LegalDocumentVisibility[merged.visibility],
          proceedingStatus: LegalProceedingStatus[merged.proceedingStatus],
          judges: input.judges.length > 0 ? input.judges : existing.judges,
          statutes: input.statutes.length > 0 ? input.statutes : existing.statutes,
        },
      });
    });
  }

  async upsertSearchHit(
    input: Parameters<LegalDocumentRepository["upsertSearchHit"]>[0],
  ): Promise<LegalDocumentRecord> {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.userId, input.caseId)) {
        throw new Error("RESEARCH_QUERY_NOT_OWNED");
      }
      const query = await transaction.researchQuery.findFirst({
        where: {
          id: input.researchQueryId,
          researchAttempt: {
            status: "RUNNING",
            researchJob: {
              status: "RUNNING",
              id: input.researchJobId,
              caseId: input.caseId,
              userId: input.userId,
            },
          },
        },
        select: { id: true, researchAttemptId: true },
      });
      if (!query) throw new Error("RESEARCH_QUERY_NOT_OWNED");

      const existing = await transaction.legalDocument.upsert({
        where: {
          sourceProvider_providerDocumentId: {
            sourceProvider: LegalSourceProvider.INDIAN_KANOON,
            providerDocumentId: input.document.providerDocumentId,
          },
        },
        create: {
          sourceProvider: LegalSourceProvider.INDIAN_KANOON,
          providerDocumentId: input.document.providerDocumentId,
          canonicalUrl: input.document.canonicalUrl,
          title: input.document.title,
          court: input.document.court,
          decisionDate: input.document.decisionDate,
          citation: input.document.citation,
          caseNumber: input.document.caseNumber,
          visibility: LegalDocumentVisibility[input.document.visibility],
          proceedingStatus: LegalProceedingStatus[input.document.proceedingStatus],
        },
        update: { canonicalUrl: input.document.canonicalUrl },
      });
      const merged = mergeCanonicalMetadata(
        existing,
        input.document,
      );
      const document = await transaction.legalDocument.update({
        where: { id: existing.id },
        data: {
          canonicalUrl: input.document.canonicalUrl,
          title: merged.title,
          court: merged.court,
          decisionDate: merged.decisionDate,
          citation: merged.citation,
          caseNumber: merged.caseNumber,
          visibility: LegalDocumentVisibility[merged.visibility],
          proceedingStatus: LegalProceedingStatus[merged.proceedingStatus],
        },
      });

      await transaction.researchQueryDocument.upsert({
        where: {
          researchQueryId_documentId: {
            researchQueryId: input.researchQueryId,
            documentId: document.id,
          },
        },
        create: {
          researchQueryId: input.researchQueryId,
          documentId: document.id,
          rank: input.rank,
          snippet: input.document.snippet,
        },
        update: {
          rank: Math.min(
            input.rank,
            (
              await transaction.researchQueryDocument.findUnique({
                where: {
                  researchQueryId_documentId: {
                    researchQueryId: input.researchQueryId,
                    documentId: document.id,
                  },
                },
                select: { rank: true },
              })
            )?.rank ?? input.rank,
          ),
          snippet: input.document.snippet,
        },
      });

      const [matchedQueryCount, currentLink] = await Promise.all([
        transaction.researchQueryDocument.count({
          where: {
            documentId: document.id,
            researchQuery: {
              researchAttemptId: query.researchAttemptId,
            },
          },
        }),
        transaction.caseLegalDocument.findUnique({
          where: {
            caseId_documentId: {
              caseId: input.caseId,
              documentId: document.id,
            },
          },
          select: { bestSearchRank: true },
        }),
      ]);
      await transaction.caseLegalDocument.upsert({
        where: {
          caseId_documentId: {
            caseId: input.caseId,
            documentId: document.id,
          },
        },
        create: {
          caseId: input.caseId,
          documentId: document.id,
          researchJobId: input.researchJobId,
          bestSearchRank: input.rank,
          matchedQueryCount,
        },
        update: {
          researchJobId: input.researchJobId,
          bestSearchRank: Math.min(
            currentLink?.bestSearchRank ?? input.rank,
            input.rank,
          ),
          matchedQueryCount,
        },
      });
      return document;
    }, { timeout: 30_000 });
  }

  async selectCandidates(
    input: Parameters<LegalDocumentRepository["selectCandidates"]>[0],
  ): Promise<LegalDocumentRecord[]> {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
      throw new Error("INVALID_CANDIDATE_LIMIT");
    }
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.userId, input.caseId)) {
        throw new Error("RESEARCH_ATTEMPT_NOT_OWNED");
      }
      const ownedAttempt = await transaction.researchAttempt.findFirst({
        where: {
          id: input.researchAttemptId,
          status: "RUNNING",
          researchJob: {
            status: "RUNNING",
            id: input.researchJobId,
            caseId: input.caseId,
            userId: input.userId,
          },
        },
        select: { id: true },
      });
      if (!ownedAttempt) throw new Error("RESEARCH_ATTEMPT_NOT_OWNED");

      const candidates = await transaction.caseLegalDocument.findMany({
        where: {
          caseId: input.caseId,
          researchJobId: input.researchJobId,
          document: { visibility: LegalDocumentVisibility.PUBLIC },
          documentId: {
            in: (
              await transaction.researchQueryDocument.findMany({
                where: {
                  researchQuery: { researchAttemptId: input.researchAttemptId },
                },
                select: { documentId: true },
                distinct: ["documentId"],
              })
            ).map(({ documentId }) => documentId),
          },
        },
        orderBy: [
          { matchedQueryCount: "desc" },
          { bestSearchRank: "asc" },
          { documentId: "asc" },
        ],
        take: input.limit,
        include: { document: true },
      });

      await transaction.caseLegalDocument.updateMany({
        where: { caseId: input.caseId, researchJobId: input.researchJobId },
        data: { selected: false },
      });
      if (candidates.length > 0) {
        await transaction.caseLegalDocument.updateMany({
          where: {
            caseId: input.caseId,
            documentId: { in: candidates.map(({ documentId }) => documentId) },
          },
          data: { selected: true },
        });
      }
      return candidates.map(({ document }) => document);
    }, { timeout: 30_000 });
  }

  async linkCorpusSelection(
    input: Parameters<LegalDocumentRepository["linkCorpusSelection"]>[0],
  ): Promise<number> {
    return this.prisma.$transaction(async (transaction) => {
      if (!await lockOwnedCase(transaction, input.claim.job.userId, input.claim.job.caseId)) {
        throw new AppError("RESEARCH_LEASE_LOST", "The research lease was lost.", 409, true);
      }
      const liveClaim = await transaction.researchJob.findFirst({
        where: {
          id: input.claim.job.id,
          caseId: input.claim.job.caseId,
          userId: input.claim.job.userId,
          status: "RUNNING",
          leaseToken: input.claim.leaseToken,
          attemptHistory: {
            some: { id: input.claim.attemptId, status: "RUNNING" },
          },
        },
        select: { id: true },
      });
      if (!liveClaim) {
        throw new AppError(
          "RESEARCH_LEASE_LOST",
          "The research lease was lost.",
          409,
          true,
        );
      }

      const bestScores = new Map<string, number>();
      for (const item of input.evidence) {
        bestScores.set(
          item.documentId,
          Math.max(bestScores.get(item.documentId) ?? Number.NEGATIVE_INFINITY, item.semanticScore),
        );
      }
      const documentIds = [...bestScores.keys()];
      const eligible = documentIds.length === 0 ? [] : await transaction.legalDocument.findMany({
        where: {
          id: { in: documentIds },
          visibility: LegalDocumentVisibility.PUBLIC,
          ingestionStatus: LegalDocumentIngestionStatus.INGESTED,
        },
        select: { id: true },
      });
      if (eligible.length !== documentIds.length) {
        throw new AppError(
          "NOT_FOUND",
          "One or more corpus documents are no longer available.",
          409,
          true,
        );
      }

      await transaction.caseLegalDocument.updateMany({
        where: {
          caseId: input.claim.job.caseId,
          researchJobId: input.claim.job.id,
        },
        data: { selected: false },
      });
      for (const documentId of documentIds) {
        const data = {
          researchJobId: input.claim.job.id,
          selected: true,
          bestSearchRank: null,
          matchedQueryCount: 0,
          retrievalScore: bestScores.get(documentId)!,
        };
        await transaction.caseLegalDocument.upsert({
          where: {
            caseId_documentId: {
              caseId: input.claim.job.caseId,
              documentId,
            },
          },
          create: {
            caseId: input.claim.job.caseId,
            documentId,
            ...data,
          },
          update: data,
        });
      }
      return documentIds.length;
    }, { timeout: 30_000 });
  }

  async markIngestionFailed(documentId: string) {
    await this.prisma.legalDocument.updateMany({
      where: {
        id: documentId,
        ingestionStatus: { not: LegalDocumentIngestionStatus.INGESTED },
      },
      data: { ingestionStatus: LegalDocumentIngestionStatus.FAILED },
    });
  }
}
