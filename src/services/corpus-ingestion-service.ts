import type { EmbeddingProvider } from "@/ai/embeddings/embedding-provider";
import { AppError } from "@/domain/errors";
import type { LoadedCorpusDocument } from "@/legal/corpus/corpus-manifest";
import { chunkLegalDocument, type LegalChunkingOptions } from "@/legal/documents/chunk-document";
import { normalizeLegalHtml } from "@/legal/documents/normalize-document";
import { normalizeLegalText } from "@/legal/documents/normalize-plain-text";
import type { LegalDocumentRepository, VectorRepository } from "@/repositories/contracts";

interface CorpusIngestionDependencies {
  legalDocuments: Pick<LegalDocumentRepository, "upsertCorpusDocumentMetadata">;
  embeddings: EmbeddingProvider;
  vectors: Pick<VectorRepository, "replaceChunks">;
  chunkConfig: LegalChunkingOptions;
  embeddingBatchSize: number;
}

export interface CorpusIngestionSummary {
  total: number;
  ingested: number;
  failed: number;
  failures: Array<{ providerDocumentId: string; category: string }>;
}

function failureCategory(error: unknown) {
  return error instanceof AppError ? error.code : "INTERNAL_ERROR";
}

function validateEmbeddings(vectors: number[][], expected: number, dimensions: number) {
  if (
    vectors.length !== expected ||
    vectors.some((vector) =>
      vector.length !== dimensions || !vector.every((value) => Number.isFinite(value)))
  ) {
    throw new AppError(
      "EMBEDDING_INVALID",
      "The embedding provider returned malformed vectors.",
      502,
      true,
    );
  }
}

export class CorpusIngestionService {
  constructor(private readonly dependencies: CorpusIngestionDependencies) {
    if (
      !Number.isInteger(dependencies.embeddingBatchSize) ||
      dependencies.embeddingBatchSize < 1 ||
      dependencies.embeddingBatchSize > 32
    ) {
      throw new AppError("INVALID_INPUT", "The embedding batch size is invalid.", 400);
    }
  }

  async ingest(documents: LoadedCorpusDocument[]): Promise<CorpusIngestionSummary> {
    const summary: CorpusIngestionSummary = {
      total: documents.length,
      ingested: 0,
      failed: 0,
      failures: [],
    };

    for (const source of documents) {
      try {
        await this.ingestOne(source);
        summary.ingested += 1;
      } catch (error) {
        summary.failed += 1;
        summary.failures.push({
          providerDocumentId: source.providerDocumentId,
          category: failureCategory(error),
        });
      }
    }
    return summary;
  }

  private async ingestOne(source: LoadedCorpusDocument) {
    const normalized = source.contentFormat === "html"
      ? normalizeLegalHtml(source.rawContent)
      : normalizeLegalText(source.rawContent);
    const document = await this.dependencies.legalDocuments.upsertCorpusDocumentMetadata({
      sourceProvider: source.provider,
      providerDocumentId: source.providerDocumentId,
      canonicalUrl: source.canonicalUrl,
      title: source.title,
      visibility: source.visibility,
      proceedingStatus: source.proceedingStatus,
      court: source.court,
      decisionDate: source.decisionDate
        ? new Date(`${source.decisionDate}T00:00:00.000Z`)
        : null,
      citation: source.citation,
      caseNumber: source.caseNumber,
      judges: source.judges,
      statutes: source.statutes,
    });
    const chunks = chunkLegalDocument(normalized.content, this.dependencies.chunkConfig);
    const embeddings: number[][] = [];
    for (
      let offset = 0;
      offset < chunks.length;
      offset += this.dependencies.embeddingBatchSize
    ) {
      const batch = chunks.slice(offset, offset + this.dependencies.embeddingBatchSize);
      const vectors = await this.dependencies.embeddings.embedDocuments(
        batch.map(({ content }) => content),
      );
      validateEmbeddings(vectors, batch.length, this.dependencies.embeddings.dimensions);
      embeddings.push(...vectors);
    }

    await this.dependencies.vectors.replaceChunks({
      documentId: document.id,
      documentContentHash: normalized.contentHash,
      rawContent: source.rawContent,
      normalizedContent: normalized.content,
      title: source.title,
      court: source.court,
      decisionDate: source.decisionDate
        ? new Date(`${source.decisionDate}T00:00:00.000Z`)
        : null,
      citation: source.citation,
      caseNumber: source.caseNumber,
      judges: source.judges,
      statutes: source.statutes,
      visibility: source.visibility,
      proceedingStatus: source.proceedingStatus,
      chunks: chunks.map((chunk, index) => ({
        ...chunk,
        embeddingModel: this.dependencies.embeddings.model,
        embedding: embeddings[index]!,
      })),
    });
  }
}
