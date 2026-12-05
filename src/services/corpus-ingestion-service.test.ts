import { describe, expect, it, vi } from "vitest";

import type { EmbeddingProvider } from "@/ai/embeddings/embedding-provider";
import type { LoadedCorpusDocument } from "@/legal/corpus/corpus-manifest";
import type {
  LegalDocumentRecord,
  LegalDocumentRepository,
  VectorRepository,
} from "@/repositories/contracts";
import { CorpusIngestionService } from "@/services/corpus-ingestion-service";

const now = new Date("2026-09-26T00:00:00.000Z");
const vector = Array.from({ length: 384 }, (_, index) => index === 0 ? 1 : 0);

function loadedDocument(overrides: Partial<LoadedCorpusDocument> = {}): LoadedCorpusDocument {
  return {
    provider: "INDIAN_KANOON",
    providerDocumentId: "12345",
    canonicalUrl: "https://indiankanoon.org/doc/12345/",
    title: "A v. B",
    contentFile: "documents/12345.html",
    contentFormat: "html",
    visibility: "PUBLIC",
    court: "Supreme Court of India",
    decisionDate: "2020-01-02",
    citation: null,
    caseNumber: null,
    proceedingStatus: "UNKNOWN",
    judges: [],
    statutes: [],
    rawContent: "<h1>A v. B</h1><p>1. The court recorded a finding.</p>",
    ...overrides,
  };
}

function canonicalDocument(providerDocumentId = "12345"): LegalDocumentRecord {
  return {
    id: `10000000-0000-4000-8000-${providerDocumentId.padStart(12, "0")}`,
    sourceProvider: "INDIAN_KANOON",
    providerDocumentId,
    canonicalUrl: `https://indiankanoon.org/doc/${providerDocumentId}/`,
    visibility: "PUBLIC",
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
  };
}

function harness(options: { malformedVectors?: boolean; failFirst?: boolean } = {}) {
  let upsertCalls = 0;
  const upsertCorpusDocumentMetadata = vi.fn(async (input) => {
    upsertCalls += 1;
    if (options.failFirst && upsertCalls === 1) throw new Error("database unavailable");
    return canonicalDocument(input.providerDocumentId);
  });
  const legalDocuments = { upsertCorpusDocumentMetadata } as unknown as LegalDocumentRepository;
  const embedDocuments = vi.fn(async (texts: string[]) => texts.map(() =>
    options.malformedVectors ? [1, 2, 3] : vector,
  ));
  const embeddings: EmbeddingProvider = {
    model: "Xenova/bge-small-en-v1.5",
    dimensions: 384,
    embedDocuments,
    embedQuery: vi.fn(async () => vector),
    embedQueries: vi.fn(async (texts) => texts.map(() => vector)),
  };
  const replaceChunks = vi.fn(async () => undefined);
  const vectors = { replaceChunks } as unknown as VectorRepository;
  const service = new CorpusIngestionService({
    legalDocuments,
    embeddings,
    vectors,
    chunkConfig: { maxChars: 35, overlapChars: 5 },
    embeddingBatchSize: 1,
  });
  return { service, upsertCorpusDocumentMetadata, embedDocuments, replaceChunks };
}

describe("CorpusIngestionService", () => {
  it("normalizes HTML, embeds chunks in bounded batches, and persists traceable chunks", async () => {
    const fixture = harness();

    await expect(fixture.service.ingest([loadedDocument()])).resolves.toEqual({
      total: 1,
      ingested: 1,
      failed: 0,
      failures: [],
    });
    expect(fixture.embedDocuments.mock.calls.every(([texts]) => texts.length === 1)).toBe(true);
    expect(fixture.replaceChunks).toHaveBeenCalledWith(expect.objectContaining({
      documentId: canonicalDocument().id,
      rawContent: expect.stringContaining("<h1>"),
      normalizedContent: expect.not.stringContaining("<h1>"),
      chunks: expect.arrayContaining([
        expect.objectContaining({ embeddingModel: "Xenova/bge-small-en-v1.5", embedding: vector }),
      ]),
    }));
  });

  it("uses deterministic plain-text normalization for text entries", async () => {
    const fixture = harness();

    await fixture.service.ingest([loadedDocument({
      contentFormat: "text",
      contentFile: "documents/12345.txt",
      rawContent: "Heading\r\n\r\n1.  A finding.",
    })]);

    expect(fixture.replaceChunks).toHaveBeenCalledWith(expect.objectContaining({
      normalizedContent: "Heading\n\n1. A finding.",
    }));
  });

  it("does not persist malformed embedding vectors", async () => {
    const fixture = harness({ malformedVectors: true });

    const summary = await fixture.service.ingest([loadedDocument()]);

    expect(summary).toMatchObject({ total: 1, ingested: 0, failed: 1 });
    expect(summary.failures[0]).toEqual({
      providerDocumentId: "12345",
      category: "EMBEDDING_INVALID",
    });
    expect(fixture.replaceChunks).not.toHaveBeenCalled();
  });

  it("continues with later documents and reports safe item failures", async () => {
    const fixture = harness({ failFirst: true });
    const second = loadedDocument({
      providerDocumentId: "12346",
      canonicalUrl: "https://indiankanoon.org/doc/12346/",
    });

    const summary = await fixture.service.ingest([loadedDocument(), second]);

    expect(summary).toEqual({
      total: 2,
      ingested: 1,
      failed: 1,
      failures: [{ providerDocumentId: "12345", category: "INTERNAL_ERROR" }],
    });
    expect(fixture.replaceChunks).toHaveBeenCalledOnce();
  });
});
