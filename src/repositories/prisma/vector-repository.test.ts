import { describe, expect, it, vi } from "vitest";

import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";

const untouchedPrisma = {
  $transaction: async () => {
    throw new Error("database should not be called for an invalid vector");
  },
  $queryRaw: async () => {
    throw new Error("database should not be called for an invalid vector");
  },
};

describe("PrismaVectorRepository vector validation", () => {
  it("allows enough transaction time to persist a normal legal document batch", async () => {
    const transaction = vi.fn(async (_work: unknown, options: unknown) => {
      expect(options).toEqual(expect.objectContaining({ timeout: 60_000 }));
    });
    const repository = new PrismaVectorRepository({ $transaction: transaction } as never);

    await repository.replaceChunks({
      documentId: "11111111-1111-4111-8111-111111111111",
      documentContentHash: "a".repeat(64),
      rawContent: "<p>text</p>",
      normalizedContent: "text",
      chunks: [{
        chunkIndex: 0,
        content: "text",
        contentHash: "b".repeat(64),
        charStart: 0,
        charEnd: 4,
        paragraphStart: 0,
        paragraphEnd: 0,
        heading: null,
        embeddingModel: "Xenova/bge-small-en-v1.5",
        embedding: Array.from({ length: 384 }, () => 0.1),
      }],
    });

    expect(transaction).toHaveBeenCalledOnce();
  });

  it("rejects malformed chunk embeddings before persistence", async () => {
    const repository = new PrismaVectorRepository(untouchedPrisma as never);

    await expect(repository.replaceChunks({
      documentId: "11111111-1111-4111-8111-111111111111",
      documentContentHash: "a".repeat(64),
      rawContent: "<p>text</p>",
      normalizedContent: "text",
      chunks: [{
        chunkIndex: 0,
        content: "text",
        contentHash: "b".repeat(64),
        charStart: 0,
        charEnd: 4,
        paragraphStart: 0,
        paragraphEnd: 0,
        heading: null,
        embeddingModel: "Xenova/bge-small-en-v1.5",
        embedding: [1, 2, 3],
      }],
    })).rejects.toMatchObject({ code: "EMBEDDING_INVALID" });
  });

  it("rejects malformed query embeddings before retrieval", async () => {
    const repository = new PrismaVectorRepository(untouchedPrisma as never);

    await expect(repository.retrieveForCase({
      userId: "22222222-2222-4222-8222-222222222222",
      caseId: "33333333-3333-4333-8333-333333333333",
      queryEmbedding: [1, 2, 3],
      topK: 5,
    })).rejects.toMatchObject({ code: "EMBEDDING_INVALID" });
  });

  it("scopes similarity retrieval to the owned case and explicitly public documents", async () => {
    const queryRaw = vi.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join("?");
      expect(sql).toContain('owned_case."userId"');
      expect(sql).toContain('d."visibility" = \'PUBLIC\'');
      expect(sql).toContain('cd."selected" = true');
      return [];
    });
    const repository = new PrismaVectorRepository({ $queryRaw: queryRaw } as never);

    await repository.retrieveForCase({
      userId: "22222222-2222-4222-8222-222222222222",
      caseId: "33333333-3333-4333-8333-333333333333",
      queryEmbedding: Array.from({ length: 384 }, () => 0.1),
      topK: 5,
    });

    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it("retrieves only active public ingested chunks from the shared corpus", async () => {
    const queryRaw = vi.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join("?");
      expect(sql).toContain('d."visibility" = \'PUBLIC\'');
      expect(sql).toContain('d."ingestionStatus" = \'INGESTED\'');
      expect(sql).toContain('c."active" = true');
      expect(sql).not.toContain('INNER JOIN "CaseLegalDocument"');
      return [];
    });
    const repository = new PrismaVectorRepository({ $queryRaw: queryRaw } as never);

    await repository.retrievePublicCorpus({
      queryEmbedding: Array.from({ length: 384 }, () => 0.1),
      topK: 12,
    });

    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it("rejects malformed global corpus queries before database access", async () => {
    const repository = new PrismaVectorRepository(untouchedPrisma as never);

    await expect(repository.retrievePublicCorpus({
      queryEmbedding: [1, 2, 3],
      topK: 5,
    })).rejects.toMatchObject({ code: "EMBEDDING_INVALID" });
    await expect(repository.retrievePublicCorpus({
      queryEmbedding: Array.from({ length: 384 }, () => 0.1),
      topK: 0,
    })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});
