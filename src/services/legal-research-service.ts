import type { EmbeddingProvider } from "@/ai/embeddings/embedding-provider";
import { AppError } from "@/domain/errors";
import type { ResearchPlan } from "@/domain/research";
import { chunkLegalDocument } from "@/legal/documents/chunk-document";
import { normalizeLegalHtml } from "@/legal/documents/normalize-document";
import type { LegalSearchProvider } from "@/legal/interfaces/legal-search-provider";
import { mapWithConcurrency } from "@/lib/async/map-with-concurrency";
import {
  researchLogger,
  type ResearchLogger,
} from "@/lib/observability/research-logger";
import type {
  LegalDocumentRepository,
  ResearchClaim,
  ResearchRepository,
  VectorRepository,
} from "@/repositories/contracts";
import type { ResearchJobService } from "@/services/research-job-service";
import type { ResearchQueryService } from "@/services/research-query-service";

export interface LegalResearchConfig {
  searchConcurrency: number;
  fetchConcurrency: number;
  resultsPerQuery: number;
  selectedDocumentLimit: number;
  embeddingBatchSize: number;
  chunkMaxChars: number;
  chunkOverlapChars: number;
  retrievalTopK: number;
}

interface LegalResearchDependencies {
  jobs: Pick<ResearchJobService, "claimForRun" | "renewLease">;
  research: ResearchRepository;
  queryGenerator: Pick<ResearchQueryService, "generate">;
  searchProvider: LegalSearchProvider;
  legalDocuments: LegalDocumentRepository;
  embeddings: EmbeddingProvider;
  vectors: VectorRepository;
  config: LegalResearchConfig;
  logger?: ResearchLogger;
  now?: () => Date;
}

export type RunResearchResult =
  | { outcome: "NOT_CLAIMED" | "LEASE_LOST" | "FAILED" }
  | { outcome: "COMPLETED"; evidenceCount: number };

function retrievalText(claim: ResearchClaim, plan: ResearchPlan) {
  const profile = claim.caseProfile;
  return [
    profile.issue,
    profile.jurisdiction,
    profile.facts,
    profile.desiredOutcome,
    ...plan.keywords,
    ...plan.statutes,
  ].filter((value): value is string => Boolean(value?.trim())).join("\n");
}

function errorDetails(error: unknown) {
  if (error instanceof AppError) {
    return { category: error.code, message: error.message };
  }
  return {
    category: "INTERNAL_ERROR",
    message: "Legal research could not be completed.",
  };
}

export class LegalResearchService {
  private readonly logger: ResearchLogger;
  private readonly now: () => Date;

  constructor(private readonly dependencies: LegalResearchDependencies) {
    this.logger = dependencies.logger ?? researchLogger;
    this.now = dependencies.now ?? (() => new Date());
  }

  async runJob(jobId: string): Promise<RunResearchResult> {
    const started = this.now();
    const claimed = await this.dependencies.jobs.claimForRun(jobId);
    if (!claimed.claimed) return { outcome: "NOT_CLAIMED" };
    const { claim } = claimed;
    this.log(claim, "QUERY_GENERATION", "started", started);

    try {
      if (!(await this.renew(claim, "QUERY_GENERATION"))) {
        return { outcome: "LEASE_LOST" };
      }
      const plan = await this.dependencies.queryGenerator.generate(
        claim.caseProfile,
        claim.conversationSummary,
      );
      const queries = await this.dependencies.research.recordQueries(claim, plan);

      if (!(await this.renew(claim, "SEARCH"))) {
        return { outcome: "LEASE_LOST" };
      }
      const discoveredIds = new Set<string>();
      await mapWithConcurrency(
        queries,
        this.dependencies.config.searchConcurrency,
        async (query) => {
          const results = await this.dependencies.searchProvider.search({
            query: query.query,
            limit: this.dependencies.config.resultsPerQuery,
          });
          for (const [index, result] of results.entries()) {
            const saved = await this.dependencies.legalDocuments.upsertSearchHit({
              userId: claim.job.userId,
              caseId: claim.job.caseId,
              researchJobId: claim.job.id,
              researchQueryId: query.id,
              rank: index + 1,
              document: result,
            });
            discoveredIds.add(saved.id);
          }
        },
      );
      const selected = await this.dependencies.legalDocuments.selectCandidates({
        userId: claim.job.userId,
        caseId: claim.job.caseId,
        researchJobId: claim.job.id,
        researchAttemptId: claim.attemptId,
        limit: this.dependencies.config.selectedDocumentLimit,
      });

      if (!(await this.renew(claim, "DOCUMENT_FETCH"))) {
        return { outcome: "LEASE_LOST" };
      }
      let ingestedCount = 0;
      await mapWithConcurrency(
        selected,
        this.dependencies.config.fetchConcurrency,
        async (document) => {
          try {
            const fetched = await this.dependencies.searchProvider.fetchDocument(
              document.providerDocumentId,
            );
            const normalized = normalizeLegalHtml(fetched.rawContent);
            if (
              document.ingestionStatus === "INGESTED" &&
              document.contentHash === normalized.contentHash
            ) {
              ingestedCount += 1;
              return;
            }
            const chunks = chunkLegalDocument(normalized.content, {
              maxChars: this.dependencies.config.chunkMaxChars,
              overlapChars: this.dependencies.config.chunkOverlapChars,
            });
            const embedded = [] as number[][];
            for (
              let offset = 0;
              offset < chunks.length;
              offset += this.dependencies.config.embeddingBatchSize
            ) {
              if (!(await this.renew(claim, "EMBEDDING"))) {
                throw new AppError(
                  "RESEARCH_LEASE_LOST",
                  "The research lease was lost.",
                  409,
                  true,
                );
              }
              embedded.push(
                ...(await this.dependencies.embeddings.embedDocuments(
                  chunks
                    .slice(offset, offset + this.dependencies.config.embeddingBatchSize)
                    .map(({ content }) => content),
                )),
              );
            }
            await this.dependencies.vectors.replaceChunks({
              documentId: document.id,
              documentContentHash: normalized.contentHash,
              rawContent: fetched.rawContent,
              normalizedContent: normalized.content,
              title: fetched.title,
              court: fetched.court,
              decisionDate: fetched.decisionDate,
              citation: fetched.citation,
              caseNumber: fetched.caseNumber,
              judges: fetched.judges,
              statutes: fetched.statutes,
              visibility: fetched.visibility,
              proceedingStatus: fetched.proceedingStatus,
              chunks: chunks.map((chunk, index) => ({
                ...chunk,
                embeddingModel: this.dependencies.embeddings.model,
                embedding: embedded[index]!,
              })),
            });
            ingestedCount += 1;
          } catch (error) {
            if (
              error instanceof AppError &&
              error.code === "RESEARCH_LEASE_LOST"
            ) {
              throw error;
            }
            await this.dependencies.legalDocuments.markIngestionFailed(document.id);
          }
        },
      );
      if (selected.length > 0 && ingestedCount === 0) {
        throw new AppError(
          "PROVIDER_FAILURE",
          "No selected legal documents could be ingested.",
          503,
          true,
        );
      }

      if (!(await this.renew(claim, "RETRIEVAL"))) {
        return { outcome: "LEASE_LOST" };
      }
      const evidence = selected.length === 0
        ? []
        : await this.dependencies.vectors.retrieveForCase({
            userId: claim.job.userId,
            caseId: claim.job.caseId,
            queryEmbedding: await this.dependencies.embeddings.embedQuery(
              retrievalText(claim, plan),
            ),
            topK: this.dependencies.config.retrievalTopK,
          });
      const completed = await this.dependencies.research.complete({
        claim,
        queryCount: queries.length,
        candidateDocumentCount: discoveredIds.size,
        selectedDocumentCount: selected.length,
        keywords: plan.keywords,
        statutes: plan.statutes,
        evidence,
        completedAt: this.now(),
      });
      if (!completed) return { outcome: "LEASE_LOST" };
      this.log(claim, "COMPLETED", "completed", started, evidence.length);
      return { outcome: "COMPLETED", evidenceCount: evidence.length };
    } catch (error) {
      if (error instanceof AppError && error.code === "RESEARCH_LEASE_LOST") {
        return { outcome: "LEASE_LOST" };
      }
      const details = errorDetails(error);
      await this.dependencies.research.fail({
        claim,
        ...details,
        failedAt: this.now(),
      });
      this.log(claim, claim.job.stage, "failed", started);
      return { outcome: "FAILED" };
    }
  }

  private renew(claim: ResearchClaim, stage: Parameters<ResearchJobService["renewLease"]>[1]) {
    return this.dependencies.jobs.renewLease(claim, stage);
  }

  private log(
    claim: ResearchClaim,
    stage: string,
    outcome: string,
    started: Date,
    documentCount?: number,
  ) {
    this.logger[outcome === "failed" ? "error" : "info"]({
      researchJobId: claim.job.id,
      caseId: claim.job.caseId,
      stage,
      provider: this.dependencies.searchProvider.name,
      durationMs: this.now().getTime() - started.getTime(),
      documentCount,
      retryCount: claim.attemptNumber - 1,
      outcome,
    });
  }
}
