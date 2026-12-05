import type { EmbeddingProvider } from "@/ai/embeddings/embedding-provider";
import { AppError } from "@/domain/errors";
import type { ResearchPlan } from "@/domain/research";
import { chunkLegalDocument } from "@/legal/documents/chunk-document";
import { normalizeLegalHtml } from "@/legal/documents/normalize-document";
import type { LegalSearchProvider } from "@/legal/interfaces/legal-search-provider";
import { mapWithConcurrency } from "@/lib/async/map-with-concurrency";
import { selectCorpusEvidence } from "@/legal/research/select-corpus-evidence";
import {
  researchLogger,
  type ResearchLogger,
} from "@/lib/observability/research-logger";
import type {
  LegalDocumentRepository,
  ResearchClaim,
  ResearchQueryRecord,
  ResearchRepository,
  RetrievedEvidence,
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
  useHybridRetrieval: boolean;
  hybridSemanticWeight: number;
  hybridLexicalWeight: number;
}

interface LegalResearchDependencies {
  jobs: Pick<ResearchJobService, "claimForRun" | "renewLease">;
  research: ResearchRepository;
  queryGenerator: Pick<ResearchQueryService, "generate">;
  researchSourceMode: "preloaded_corpus" | "live_indian_kanoon";
  searchProvider?: LegalSearchProvider;
  legalDocuments: LegalDocumentRepository;
  embeddings: EmbeddingProvider;
  vectors: VectorRepository;
  config: LegalResearchConfig;
  logger?: ResearchLogger;
  now?: () => Date;
}

interface ResearchPathResult {
  candidateDocumentCount: number;
  selectedDocumentCount: number;
  evidence: RetrievedEvidence[];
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
    ...plan.queries.map(({ query }) => query),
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
      const path = this.dependencies.researchSourceMode === "preloaded_corpus"
        ? await this.runPreloadedCorpusPath(claim, plan)
        : await this.runLiveProviderPath(claim, plan, queries);
      const completed = await this.dependencies.research.complete({
        claim,
        queryCount: queries.length,
        candidateDocumentCount: path.candidateDocumentCount,
        selectedDocumentCount: path.selectedDocumentCount,
        keywords: plan.keywords,
        statutes: plan.statutes,
        evidence: path.evidence,
        completedAt: this.now(),
      });
      if (!completed) return { outcome: "LEASE_LOST" };
      this.log(claim, "COMPLETED", "completed", started, path.evidence.length);
      return { outcome: "COMPLETED", evidenceCount: path.evidence.length };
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

  private async runPreloadedCorpusPath(
    claim: ResearchClaim,
    plan: ResearchPlan,
  ): Promise<ResearchPathResult> {
    await this.requireLease(claim, "RETRIEVAL");
    const poolLimit = Math.min(50, Math.max(
      this.dependencies.config.retrievalTopK,
      this.dependencies.config.retrievalTopK * 4,
    ));
    const pools: RetrievedEvidence[][] = [];
    const useHybrid = this.dependencies.config.useHybridRetrieval ?? false;
    const semanticWeight = this.dependencies.config.hybridSemanticWeight ?? 1.0;
    const lexicalWeight = this.dependencies.config.hybridLexicalWeight ?? 1.0;

    // Batch all query embeddings for better performance
    const queryTexts = plan.queries.map(({ query }) => query);
    const queryEmbeddings = await this.dependencies.embeddings.embedQueries(queryTexts);

    for (let i = 0; i < plan.queries.length; i++) {
      const query = queryTexts[i];
      const queryEmbedding = queryEmbeddings[i];
      if (!queryEmbedding || !query) {
        throw new AppError("EMBEDDING_INVALID", "Query embedding or text was not returned.", 502, true);
      }

      let general: RetrievedEvidence[];
      if (useHybrid && typeof this.dependencies.vectors.retrievePublicCorpusHybrid === "function") {
        general = await this.dependencies.vectors.retrievePublicCorpusHybrid({
          queryEmbedding,
          queryText: query,
          topK: poolLimit,
          semanticWeight,
          lexicalWeight,
        });
      } else {
        general = await this.dependencies.vectors.retrievePublicCorpus({ queryEmbedding, topK: poolLimit });
      }
      pools.push(general);

      // Search primary statutory text separately: short provisions otherwise lose
      // against factually similar judgment introductions in the shared vector pool.
      let statutory: RetrievedEvidence[];
      if (useHybrid && typeof this.dependencies.vectors.retrievePublicCorpusHybrid === "function") {
        statutory = await this.dependencies.vectors.retrievePublicCorpusHybrid({
          queryEmbedding,
          queryText: query,
          topK: 3,
          kind: "STATUTE",
          semanticWeight,
          lexicalWeight,
        });
      } else {
        statutory = await this.dependencies.vectors.retrievePublicCorpus({ queryEmbedding, topK: 3, kind: "STATUTE" });
      }
      pools.push(statutory.filter(item => item.semanticScore >= (general[0]?.semanticScore ?? item.semanticScore) - .15));
      await this.requireLease(claim, "RETRIEVAL");
    }
    const evidence = selectCorpusEvidence(pools, {
      topK: this.dependencies.config.retrievalTopK,
      documentLimit: this.dependencies.config.selectedDocumentLimit,
      coverageWindow: this.dependencies.config.resultsPerQuery,
    });
    const selectedDocumentCount = await this.dependencies.legalDocuments.linkCorpusSelection({
      claim,
      evidence,
    });
    const candidateDocumentCount = new Set(pools.flat().map(({ documentId }) => documentId)).size;
    return { candidateDocumentCount, selectedDocumentCount, evidence };
  }

  private async runLiveProviderPath(
    claim: ResearchClaim,
    plan: ResearchPlan,
    queries: ResearchQueryRecord[],
  ): Promise<ResearchPathResult> {
    const provider = this.dependencies.searchProvider;
    if (!provider) {
      throw new AppError(
        "PROVIDER_FAILURE",
        "Live Indian Kanoon research is not configured.",
        503,
        false,
      );
    }
    await this.requireLease(claim, "SEARCH");
    const discoveredIds = new Set<string>();
    await mapWithConcurrency(
      queries,
      this.dependencies.config.searchConcurrency,
      async (query) => {
        const results = await provider.search({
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

    await this.requireLease(claim, "DOCUMENT_FETCH");
    let ingestedCount = 0;
    await mapWithConcurrency(
      selected,
      this.dependencies.config.fetchConcurrency,
      async (document) => {
        try {
          const fetched = await provider.fetchDocument(document.providerDocumentId);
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
          const embedded: number[][] = [];
          for (
            let offset = 0;
            offset < chunks.length;
            offset += this.dependencies.config.embeddingBatchSize
          ) {
            await this.requireLease(claim, "EMBEDDING");
            embedded.push(...await this.dependencies.embeddings.embedDocuments(
              chunks
                .slice(offset, offset + this.dependencies.config.embeddingBatchSize)
                .map(({ content }) => content),
            ));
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
          if (error instanceof AppError && error.code === "RESEARCH_LEASE_LOST") throw error;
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

    await this.requireLease(claim, "RETRIEVAL");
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
    return {
      candidateDocumentCount: discoveredIds.size,
      selectedDocumentCount: selected.length,
      evidence,
    };
  }

  private async requireLease(
    claim: ResearchClaim,
    stage: Parameters<ResearchJobService["renewLease"]>[1],
  ) {
    if (!(await this.renew(claim, stage))) {
      throw new AppError(
        "RESEARCH_LEASE_LOST",
        "The research lease was lost.",
        409,
        true,
      );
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
      provider: this.dependencies.searchProvider?.name ?? "preloaded-corpus",
      durationMs: this.now().getTime() - started.getTime(),
      documentCount,
      retryCount: claim.attemptNumber - 1,
      outcome,
    });
  }
}
