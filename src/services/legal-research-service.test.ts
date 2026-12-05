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
  confirmedAt: null,
  confirmedHash: null,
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
  sourceMode?: "preloaded_corpus" | "live_indian_kanoon";
  corpusEvidence?: RetrievedEvidence[];
  loseLeaseAtCall?: number;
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
  let renewalCount = 0;
  const jobService = {
    claimForRun: vi.fn(async () => options.claimed === false
      ? { claimed: false as const }
      : { claimed: true as const, claim }),
    renewLease: vi.fn(async () => {
      renewalCount += 1;
      return renewalCount !== options.loseLeaseAtCall;
    }),
  };
  const legalDocuments = {
    upsertCorpusDocumentMetadata: vi.fn(async () => document),
    upsertSearchHit: vi.fn(async () => document),
    selectCandidates: vi.fn(async () => options.partialFetchFailure
      ? [document, secondDocument]
      : [document]),
    linkCorpusSelection: vi.fn(async (
      input: Parameters<LegalDocumentRepository["linkCorpusSelection"]>[0],
    ) => new Set(input.evidence.map(({ documentId }) => documentId)).size),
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
    embedQueries: vi.fn(async (texts) => texts.map(() => vector)),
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
    retrievePublicCorpus: vi.fn(async (input: Parameters<VectorRepository["retrievePublicCorpus"]>[0]) => { void input; return options.corpusEvidence ?? [evidence]; }),
    retrievePublicCorpusHybrid: vi.fn(async (input: Parameters<VectorRepository["retrievePublicCorpusHybrid"]>[0]) => { void input; return options.corpusEvidence ?? [evidence]; }),
  } satisfies VectorRepository;
  const service = new LegalResearchService({
    jobs: jobService,
    research,
    queryGenerator: { generate: vi.fn(async () => plan) },
    searchProvider: provider,
    legalDocuments,
    embeddings,
    vectors,
    researchSourceMode: options.sourceMode ?? "live_indian_kanoon",
    config: {
      searchConcurrency: 2,
      fetchConcurrency: 2,
      resultsPerQuery: 5,
      selectedDocumentLimit: 8,
      embeddingBatchSize: 8,
      chunkMaxChars: 1_800,
      chunkOverlapChars: 200,
      retrievalTopK: 12,
      useHybridRetrieval: false,
      hybridSemanticWeight: 1.0,
      hybridLexicalWeight: 1.0,
    },
    now: () => now,
  });
  return {
    service,
    complete,
    fail,
    recordQueries,
    legalDocuments,
    vectors,
    jobService,
    provider,
    embeddings,
    evidence,
  };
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

  it("retrieves a deterministic diverse selection from the preloaded corpus without provider calls", async () => {
    const firstDocumentChunks = [0.97, 0.96, 0.95].map((semanticScore, index) => ({
      ...createFixture().evidence,
      chunkId: `50000000-0000-4000-8000-00000000000${index + 1}`,
      chunkIndex: index,
      semanticScore,
    }));
    const otherDocument = {
      ...createFixture().evidence,
      chunkId: "50000000-0000-4000-8000-000000000004",
      documentId: secondDocument.id,
      providerDocumentId: secondDocument.providerDocumentId,
      canonicalUrl: secondDocument.canonicalUrl,
      title: secondDocument.title,
      semanticScore: 0.94,
    };
    const fixture = createFixture({
      sourceMode: "preloaded_corpus",
      corpusEvidence: [...firstDocumentChunks, otherDocument],
    });

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({
      outcome: "COMPLETED",
      evidenceCount: 3,
    });

    expect(fixture.recordQueries).toHaveBeenCalledOnce();
    expect(fixture.provider.search).not.toHaveBeenCalled();
    expect(fixture.provider.fetchDocument).not.toHaveBeenCalled();
    expect(fixture.embeddings.embedQueries).toHaveBeenCalledOnce();
    expect(fixture.embeddings.embedQueries).toHaveBeenCalledWith(
      expect.arrayContaining(plan.queries.map(q => expect.stringContaining(q.query)))
    );
    expect(fixture.vectors.retrievePublicCorpus).toHaveBeenCalledTimes(plan.queries.length * 2);
    expect(fixture.legalDocuments.linkCorpusSelection).toHaveBeenCalledWith({
      claim,
      evidence: [firstDocumentChunks[0], otherDocument, firstDocumentChunks[1]],
    });
    expect(fixture.complete).toHaveBeenCalledWith(expect.objectContaining({
      candidateDocumentCount: 2,
      selectedDocumentCount: 2,
      evidence: [firstDocumentChunks[0], otherDocument, firstDocumentChunks[1]],
    }));
  });

  it("reserves relevant statutory text while excluding remote statutory matches", async () => {
    const fixture = createFixture({ sourceMode: "preloaded_corpus" });
    const statute = { ...fixture.evidence, chunkId: "statute", documentId: "statute-doc", court: null, title: "Section 106 in The Transfer Of Property Act, 1882", semanticScore: fixture.evidence.semanticScore - .03 };
    const remote = { ...statute, chunkId: "remote", documentId: "remote-doc", semanticScore: .1 };
    fixture.vectors.retrievePublicCorpus.mockImplementation(async ({ kind }) => kind === "STATUTE" ? [statute, remote] : [fixture.evidence]);
    await fixture.service.runJob(claim.job.id);
    expect(fixture.complete).toHaveBeenCalledWith(expect.objectContaining({ evidence: [fixture.evidence, statute] }));
  });

  it("completes corpus research with no evidence when the eligible corpus is empty", async () => {
    const fixture = createFixture({ sourceMode: "preloaded_corpus", corpusEvidence: [] });

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({
      outcome: "COMPLETED",
      evidenceCount: 0,
    });
    expect(fixture.legalDocuments.linkCorpusSelection).toHaveBeenCalledWith({ claim, evidence: [] });
    expect(fixture.complete).toHaveBeenCalledWith(expect.objectContaining({
      candidateDocumentCount: 0,
      selectedDocumentCount: 0,
      evidence: [],
    }));
  });

  it("does not link or complete when the lease is lost after corpus retrieval", async () => {
    const fixture = createFixture({ sourceMode: "preloaded_corpus", loseLeaseAtCall: 3 });

    await expect(fixture.service.runJob(claim.job.id)).resolves.toEqual({ outcome: "LEASE_LOST" });
    expect(fixture.vectors.retrievePublicCorpus).toHaveBeenCalledTimes(2);
    expect(fixture.legalDocuments.linkCorpusSelection).not.toHaveBeenCalled();
    expect(fixture.complete).not.toHaveBeenCalled();
  });
});
