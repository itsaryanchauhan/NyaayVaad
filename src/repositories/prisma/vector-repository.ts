import { EMBEDDING_DIMENSIONS } from "@/ai/embeddings/constants";
import { AppError } from "@/domain/errors";
import {
  LegalDocumentIngestionStatus,
  LegalDocumentVisibility,
  LegalProceedingStatus,
} from "@/generated/prisma/enums";
import { type PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import type {
  IngestedDocumentCommit,
  RetrievedEvidence,
  VectorRepository,
} from "@/repositories/contracts";

function validateVector(vector: number[]) {
  if (
    vector.length !== EMBEDDING_DIMENSIONS ||
    !vector.every((value) => Number.isFinite(value))
  ) {
    throw new AppError(
      "EMBEDDING_INVALID",
      "The embedding has invalid dimensions or values.",
      502,
      true,
    );
  }
}

function vectorLiteral(vector: number[]) {
  validateVector(vector);
  return `[${vector.join(",")}]`;
}

function validateTopK(topK: number) {
  if (!Number.isInteger(topK) || topK < 1 || topK > 50) {
    throw new AppError("INVALID_INPUT", "The retrieval limit is invalid.", 400);
  }
}

export class PrismaVectorRepository implements VectorRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async replaceChunks(input: IngestedDocumentCommit) {
    for (const chunk of input.chunks) validateVector(chunk.embedding);
    if (input.chunks.length === 0) {
      throw new AppError("INVALID_INPUT", "A document must have at least one chunk.", 400);
    }

    await this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.legalDocument.findUniqueOrThrow({
        where: { id: input.documentId },
      });
      await transaction.legalDocumentChunk.updateMany({
        where: { documentId: input.documentId, active: true },
        data: { active: false },
      });

      for (const chunk of input.chunks) {
        const embedding = vectorLiteral(chunk.embedding);
        await transaction.$executeRaw`
          INSERT INTO "LegalDocumentChunk" (
            "id", "documentId", "documentContentHash", "chunkIndex",
            "content", "contentHash", "active", "charStart", "charEnd",
            "paragraphStart", "paragraphEnd", "heading", "embeddingModel",
            "embedding", "createdAt"
          ) VALUES (
            gen_random_uuid(), ${input.documentId}::uuid,
            ${input.documentContentHash}, ${chunk.chunkIndex}, ${chunk.content},
            ${chunk.contentHash}, true, ${chunk.charStart}, ${chunk.charEnd},
            ${chunk.paragraphStart}, ${chunk.paragraphEnd}, ${chunk.heading},
            ${chunk.embeddingModel}, ${embedding}::vector, CURRENT_TIMESTAMP
          )
          ON CONFLICT ("documentId", "documentContentHash", "chunkIndex")
          DO UPDATE SET
            "content" = EXCLUDED."content",
            "contentHash" = EXCLUDED."contentHash",
            "active" = true,
            "charStart" = EXCLUDED."charStart",
            "charEnd" = EXCLUDED."charEnd",
            "paragraphStart" = EXCLUDED."paragraphStart",
            "paragraphEnd" = EXCLUDED."paragraphEnd",
            "heading" = EXCLUDED."heading",
            "embeddingModel" = EXCLUDED."embeddingModel",
            "embedding" = EXCLUDED."embedding"
        `;
      }

      const visibility =
        existing.visibility === LegalDocumentVisibility.RESTRICTED ||
        input.visibility === "RESTRICTED"
          ? LegalDocumentVisibility.RESTRICTED
          : input.visibility === "PUBLIC"
            ? LegalDocumentVisibility.PUBLIC
            : existing.visibility;
      const proceedingStatus =
        input.proceedingStatus && input.proceedingStatus !== "UNKNOWN"
          ? LegalProceedingStatus[input.proceedingStatus]
          : existing.proceedingStatus;
      await transaction.legalDocument.update({
        where: { id: input.documentId },
        data: {
          rawContent: input.rawContent,
          normalizedContent: input.normalizedContent,
          contentHash: input.documentContentHash,
          ingestionStatus: LegalDocumentIngestionStatus.INGESTED,
          ingestedAt: new Date(),
          ...(input.title?.trim() ? { title: input.title } : {}),
          ...(input.court ? { court: input.court } : {}),
          ...(input.decisionDate !== undefined
            ? { decisionDate: input.decisionDate ?? existing.decisionDate }
            : {}),
          ...(input.citation ? { citation: input.citation } : {}),
          ...(input.caseNumber ? { caseNumber: input.caseNumber } : {}),
          ...(input.judges !== undefined ? { judges: input.judges } : {}),
          ...(input.statutes !== undefined ? { statutes: input.statutes } : {}),
          visibility,
          proceedingStatus,
        },
      });
    }, { timeout: 60_000 });
  }

  async retrieveForCase(input: {
    userId: string;
    caseId: string;
    queryEmbedding: number[];
    topK: number;
  }): Promise<RetrievedEvidence[]> {
    const embedding = vectorLiteral(input.queryEmbedding);
    validateTopK(input.topK);
    return this.prisma.$queryRaw<RetrievedEvidence[]>`
      SELECT
        c."id" AS "chunkId",
        d."id" AS "documentId",
        c."content",
        (1 - (c."embedding" <=> ${embedding}::vector))::double precision AS "semanticScore",
        d."sourceProvider"::text AS "sourceProvider",
        d."providerDocumentId",
        d."canonicalUrl",
        d."title",
        d."court",
        d."decisionDate",
        d."citation",
        d."caseNumber",
        c."chunkIndex",
        c."heading",
        c."charStart",
        c."charEnd",
        c."paragraphStart",
        c."paragraphEnd"
      FROM "LegalDocumentChunk" c
      INNER JOIN "LegalDocument" d ON d."id" = c."documentId"
      INNER JOIN "CaseLegalDocument" cd ON cd."documentId" = d."id"
      INNER JOIN "Case" owned_case ON owned_case."id" = cd."caseId"
      WHERE owned_case."id" = ${input.caseId}::uuid
        AND owned_case."userId" = ${input.userId}::uuid
        AND cd."selected" = true
        AND d."visibility" = 'PUBLIC'::"LegalDocumentVisibility"
        AND d."ingestionStatus" = 'INGESTED'::"LegalDocumentIngestionStatus"
        AND c."active" = true
        AND c."embedding" IS NOT NULL
      ORDER BY c."embedding" <=> ${embedding}::vector, c."id" ASC
      LIMIT ${input.topK}
    `;
  }

  async retrievePublicCorpus(input: {
    queryEmbedding: number[];
    topK: number;
    kind?: "STATUTE";
  }): Promise<RetrievedEvidence[]> {
    const embedding = vectorLiteral(input.queryEmbedding);
    validateTopK(input.topK);
    return this.prisma.$queryRaw<RetrievedEvidence[]>`
      SELECT
        c."id" AS "chunkId",
        d."id" AS "documentId",
        c."content",
        (1 - (c."embedding" <=> ${embedding}::vector))::double precision AS "semanticScore",
        d."sourceProvider"::text AS "sourceProvider",
        d."providerDocumentId",
        d."canonicalUrl",
        d."title",
        d."court",
        d."decisionDate",
        d."citation",
        d."caseNumber",
        c."chunkIndex",
        c."heading",
        c."charStart",
        c."charEnd",
        c."paragraphStart",
        c."paragraphEnd"
      FROM "LegalDocumentChunk" c
      INNER JOIN "LegalDocument" d ON d."id" = c."documentId"
      WHERE d."visibility" = 'PUBLIC'::"LegalDocumentVisibility"
        AND d."ingestionStatus" = 'INGESTED'::"LegalDocumentIngestionStatus"
        AND (${input.kind !== "STATUTE"} OR (d."court" IS NULL AND d."title" ~* '^Section[[:space:]]+[0-9]+[[:space:]]+in[[:space:]]'))
        AND c."active" = true
        AND c."embedding" IS NOT NULL
      ORDER BY c."embedding" <=> ${embedding}::vector, c."id" ASC
      LIMIT ${input.topK}
    `;
  }
}
