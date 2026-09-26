import { describe, expect, it, vi } from "vitest";

import type { EmbeddingProvider } from "@/ai/embeddings/embedding-provider";
import type { ResearchPlan } from "@/domain/research";
import type { FetchedLegalDocument, LegalSearchProvider } from "@/legal/interfaces/legal-search-provider";
import type {
  LegalDocumentRecord,
  LegalDocumentRepository,
  ResearchClaim,
  ResearchRepository,
  RetrievedEvidence,
  VectorRepository,
} from "@/repositories/contracts";
import { LegalResearchService } from "@/services/legal-research-service";

const now = new Date("2026-09-25T12:00:00.000Z");
const vector = Array.from({ length: 384 }, (_, index) => (index === 0 ? 1 : 0));
const profile: ResearchClaim["caseProfile"] = {
  id: "10000000-0000-4000-8000-000000000001",
  caseId: "10000000-0000-4000-8000-000000000002",
  issue: "Wrongful termination",
  issueConfidence: 0.9,
  jurisdiction: "Delhi",
  jurisdictionConfidence: 0.9,
  facts: "Dismissed without a hearing.",
  factsConfidence: 0.9,
  desiredOutcome: "Compensation",
  desiredOutcomeConfidence: 0.9,
  completenessScore: 0.9,
  createdAt: now,
  updatedAt: now,
};
const claim: ResearchClaim = {
  job: {
    id: "10000000-0000-4000-8000-000000000003",
    caseId: profile.caseId,
    userId: "10000000-0000-4000-8000-000000000004",
    status: "RUNNING",
    attempts: 1,
    stage: "QUERY_GENERATION",
    errorCategory: null,
    errorMessage: null,
    leaseToken: "10000000-0000-4000-8000-000000000005",
    leaseExpiresAt: new Date("2026-09-25T12:05:00.000Z"),
    startedAt: now,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  attemptId: "10000000-0000-4000-8000-000000000006",
  attemptNumber: 1,
  leaseToken: "10000000-0000-4000-8000-000000000005",
  caseProfile: profile,
  conversationSummary: null,
};
const plan: ResearchPlan = {
  queries: [
    { query: "wrongful termination Delhi", purpose: "issue" },
    { query: "natural justice dismissal India", purpose: "legal principle" },
    { query: "employment compensation Delhi", purpose: "remedy" },
  ],
  keywords: ["wrongful termination"],
  statutes: ["Industrial Disputes Act"],
};
const document: LegalDocumentRecord = {
  id: "10000000-0000-4000-8000-000000000007",
  sourceProvider: "INDIAN_KANOON",
  providerDocumentId: "12345",
  canonicalUrl: "https://indiankanoon.org/doc/12345/",
  visibility: "PUBLIC",
  proceedingStatus: "UNKNOWN",
  ingestionStatus: "DISCOVERED",
  title: "A v. B",
  court: "Delhi High Court",
  decisionDate: null,
  citation: "2020 DHC 1",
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
const fetched: FetchedLegalDocument = {
  providerDocumentId: "12345",
  title: "A v. B",
  snippet: "",
  court: "Delhi High Court",
  decisionDate: null,
  citation: "2020 DHC 1",
  caseNumber: null,
  visibility: "PUBLIC",
  proceedingStatus: "UNKNOWN",
  canonicalUrl: document.canonicalUrl,
  rawContent: "<h1>A v. B</h1><p>1. Dismissal without a hearing violated natural justice.</p>",
  judges: ["Justice Example"],
  statutes: ["Industrial Disputes Act"],
};
const secondDocument: LegalDocumentRecord = {
  ...document,
  id: "10000000-0000-4000-8000-000000000009",
  providerDocumentId: "12346",
  canonicalUrl: "https://indiankanoon.org/doc/12346/",
  title: "C v. D",
};

function createFixture(options: {
  fetchFailure?: boolean;
  partialFetchFailure?: boolean;
  claimed?: boolean;
} = {}) {
  const complete = vi.fn(async () => true);
  const fail = vi.fn(async () => true);
  const recordQueries = vi.fn(async () => plan.queries.map((query, position) => ({
    id: `query-${position}`,
    researchAttemptId: claim.attemptId,
    position,
    ...query,
    createdAt: now,
  })));
  const research = {
    recordQueries,
    complete,
    fail,
  } as unknown as ResearchRepository;
  const jobService = {
    claimForRun: vi.fn(async () => options.claimed === false
      ? { claimed: false as const }
      : { claimed: true as const, claim }),
    renewLease: vi.fn(async () => true),
  };
  const legalDocuments = {
    upsertCorpusDocumentMetadata: vi.fn(async () => document),
    upsertSearchHit: vi.fn(async () => document),
    selectCandidates: vi.fn(async () => options.partialFetchFailure
      ? [document, secondDocument]
      : [document]),
    linkCorpusSelection: vi.fn(async () => 1),
    markIngestionFailed: vi.fn(async () => undefined),
  } satisfies LegalDocumentRepository;
  const provider: LegalSearchProvider = {
    name: "indian-kanoon",
    search: vi.fn(async () => [{ ...fetched, rawContent: undefined, judges: undefined, statutes: undefined } as never]),
    fetchDocument: vi.fn(async (providerDocumentId) => {
      if (
        options.fetchFailure ||
        (options.partialFetchFailure && providerDocumentId === "12346")
      ) throw new Error("fetch failed");
      return fetched;
    }),
  };
  const embeddings: EmbeddingProvider = {
    model: "Xenova/bge-small-en-v1.5",
    dimensions: 384,
    embedDocuments: vi.fn(async (texts) => texts.map(() => vector)),
    embedQuery: vi.fn(async () => vector),
  };
  const evidence: RetrievedEvidence = {
    chunkId: "10000000-0000-4000-8000-000000000008",
    documentId: document.id,
    content: "Dismissal without a hearing violated natural justice.",
    semanticScore: 0.93,
    sourceProvider: "INDIAN_KANOON",
    providerDocumentId: "12345",
    canonicalUrl: document.canonicalUrl,
    title: document.title,
    court: document.court,
    decisionDate: null,
    citation: document.citation,
    caseNumber: null,
    chunkIndex: 0,
    heading: "A v. B",
    charStart: 0,
    charEnd: 55,
    paragraphStart: 0,
    paragraphEnd: 1,
  };
  const vectors = {
    replaceChunks: vi.fn(async () => undefined),
    retrieveForCase: vi.fn(async () => [evidence]),
    retrievePublicCorpus: vi.fn(async () => [evidence]),
  } satisfies VectorRepository;
  const service = new LegalResearchService({
    jobs: jobService,
    research,
    queryGenerator: { generate: vi.fn(async () => plan) },
    searchProvider: provider,
    legalDocuments,
    embeddings,
    vectors,
    config: {
      searchConcurrency: 2,
      fetchConcurrency: 2,
      resultsPerQuery: 5,
      selectedDocumentLimit: 8,
      embeddingBatchSize: 8,
      chunkMaxChars: 1_800,
      chunkOverlapChars: 200,
      retrievalTopK: 12,
    },
    now: () => now,
  });
  return { service, complete, fail, legalDocuments, vectors, jobService };
}

describe("LegalResearchService", () => {
  it("claims, researches, embeds, retrieves, and persists traceable evidence", async () => {
    const fixture = createFixture();

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({
      outcome: "COMPLETED",
      evidenceCount: 1,
    });
    expect(fixture.vectors.replaceChunks).toHaveBeenCalledOnce();
    expect(fixture.complete).toHaveBeenCalledWith(expect.objectContaining({
      claim,
      queryCount: 3,
      selectedDocumentCount: 1,
      evidence: [expect.objectContaining({ chunkId: expect.any(String), providerDocumentId: "12345" })],
    }));
    expect(fixture.fail).not.toHaveBeenCalled();
  });

  it("makes duplicate runJob invocations a no-op when the atomic claim loses", async () => {
    const fixture = createFixture({ claimed: false });

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({ outcome: "NOT_CLAIMED" });
    expect(fixture.complete).not.toHaveBeenCalled();
  });

  it("marks an attempt failed when all selected document fetches fail", async () => {
    const fixture = createFixture({ fetchFailure: true });

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({ outcome: "FAILED" });
    expect(fixture.legalDocuments.markIngestionFailed).toHaveBeenCalledWith(document.id);
    expect(fixture.fail).toHaveBeenCalledOnce();
    expect(fixture.complete).not.toHaveBeenCalled();
  });

  it("keeps successful ingestion and completes when one selected document fails", async () => {
    const fixture = createFixture({ partialFetchFailure: true });

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({
      outcome: "COMPLETED",
      evidenceCount: 1,
    });
    expect(fixture.legalDocuments.markIngestionFailed).toHaveBeenCalledWith(secondDocument.id);
    expect(fixture.vectors.replaceChunks).toHaveBeenCalledOnce();
    expect(fixture.complete).toHaveBeenCalledWith(expect.objectContaining({
      selectedDocumentCount: 2,
    }));
  });

  it("refuses to continue after a lease renewal is lost", async () => {
    const fixture = createFixture();
    vi.mocked(fixture.jobService.renewLease).mockResolvedValue(false);

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({ outcome: "LEASE_LOST" });
    expect(fixture.complete).not.toHaveBeenCalled();
    expect(fixture.fail).not.toHaveBeenCalled();
  });
});
