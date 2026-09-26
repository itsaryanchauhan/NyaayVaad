import { describe, expect, it, vi } from "vitest";

import type { LegalDocumentRecord } from "@/repositories/contracts";
import { PrismaLegalDocumentRepository } from "@/repositories/prisma/legal-document-repository";

const now = new Date("2026-09-26T00:00:00.000Z");

function documentRecord(overrides: Partial<LegalDocumentRecord> = {}): LegalDocumentRecord {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    sourceProvider: "INDIAN_KANOON",
    providerDocumentId: "12345",
    canonicalUrl: "https://indiankanoon.org/doc/12345/",
    visibility: "UNKNOWN",
    proceedingStatus: "UNKNOWN",
    ingestionStatus: "DISCOVERED",
    title: "A v. B",
    court: null,
    decisionDate: null,
    citation: null,
    caseNumber: null,
    judges: [],
    statutes: [],
    rawContent: null,
    normalizedContent: null,
    contentHash: null,
    ingestedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    sourceProvider: "INDIAN_KANOON" as const,
    providerDocumentId: "12345",
    canonicalUrl: "https://indiankanoon.org/doc/12345/",
    title: "A v. B",
    visibility: "PUBLIC" as const,
    proceedingStatus: "UNKNOWN" as const,
    court: null,
    decisionDate: null,
    citation: null,
    caseNumber: null,
    judges: [],
    statutes: [],
    ...overrides,
  };
}

function harness(existing = documentRecord()) {
  const upsert = vi.fn(async () => existing);
  const update = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
    ...existing,
    ...data,
  }));
  const transaction = { legalDocument: { upsert, update } };
  const prisma = {
    $transaction: async (operation: (client: typeof transaction) => Promise<unknown>) => operation(transaction),
  };
  return {
    upsert,
    update,
    repository: new PrismaLegalDocumentRepository(prisma as never),
  };
}

describe("PrismaLegalDocumentRepository corpus metadata", () => {
  it("upserts by stable provider identity rather than title metadata", async () => {
    const { repository, upsert } = harness();

    await repository.upsertCorpusDocumentMetadata(input());

    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        sourceProvider_providerDocumentId: {
          sourceProvider: "INDIAN_KANOON",
          providerDocumentId: "12345",
        },
      },
    }));
  });

  it("does not weaken an existing restricted classification", async () => {
    const { repository, update } = harness(documentRecord({ visibility: "RESTRICTED" }));

    const result = await repository.upsertCorpusDocumentMetadata(input({ visibility: "PUBLIC" }));

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ visibility: "RESTRICTED" }),
    }));
    expect(result.visibility).toBe("RESTRICTED");
  });

  it("keeps similar titles separate when provider document ids differ", async () => {
    const { repository, upsert } = harness();

    await repository.upsertCorpusDocumentMetadata(input({ providerDocumentId: "12345" }));
    await repository.upsertCorpusDocumentMetadata(input({
      providerDocumentId: "67890",
      canonicalUrl: "https://indiankanoon.org/doc/67890/",
    }));

    expect(upsert).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { sourceProvider_providerDocumentId: expect.objectContaining({ providerDocumentId: "12345" }) },
    }));
    expect(upsert).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { sourceProvider_providerDocumentId: expect.objectContaining({ providerDocumentId: "67890" }) },
    }));
  });
});
