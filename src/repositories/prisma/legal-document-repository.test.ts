import { describe, expect, it, vi } from "vitest";

import type {
  LegalDocumentRecord,
  ResearchClaim,
  RetrievedEvidence,
} from "@/repositories/contracts";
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

const claim: ResearchClaim = {
  job: {
    id: "20000000-0000-4000-8000-000000000001",
    caseId: "20000000-0000-4000-8000-000000000002",
    userId: "20000000-0000-4000-8000-000000000003",
    status: "RUNNING",
    attempts: 1,
    stage: "RETRIEVAL",
    errorCategory: null,
    errorMessage: null,
    leaseToken: "20000000-0000-4000-8000-000000000004",
    leaseExpiresAt: new Date("2026-09-26T00:05:00.000Z"),
    startedAt: now,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  attemptId: "20000000-0000-4000-8000-000000000005",
  attemptNumber: 1,
  leaseToken: "20000000-0000-4000-8000-000000000004",
  caseProfile: {
    id: "20000000-0000-4000-8000-000000000006",
    caseId: "20000000-0000-4000-8000-000000000002",
    issue: "Termination",
    issueConfidence: 0.9,
    jurisdiction: "Delhi",
    jurisdictionConfidence: 0.9,
    facts: "Dismissed without notice",
    factsConfidence: 0.9,
    desiredOutcome: "Compensation",
    desiredOutcomeConfidence: 0.9,
    completenessScore: 0.9,
    confirmedAt: null,
    confirmedHash: null,
    createdAt: now,
    updatedAt: now,
  },
  conversationSummary: null,
};

function evidence(documentId: string, chunkId: string, semanticScore: number): RetrievedEvidence {
  return {
    chunkId,
    documentId,
    content: "The court considered natural justice.",
    semanticScore,
    sourceProvider: "INDIAN_KANOON",
    providerDocumentId: documentId,
    canonicalUrl: `https://indiankanoon.org/doc/${documentId}/`,
    title: "A v. B",
    court: "Delhi High Court",
    decisionDate: null,
    citation: null,
    caseNumber: null,
    chunkIndex: 0,
    heading: null,
    charStart: 0,
    charEnd: 42,
    paragraphStart: 0,
    paragraphEnd: 0,
  };
}

function linkHarness(owned = true) {
  const findFirst = vi.fn(async () => owned ? { id: claim.job.id } : null);
  const documentIds = [
    "30000000-0000-4000-8000-000000000001",
    "30000000-0000-4000-8000-000000000002",
  ];
  const findMany = vi.fn(async () => documentIds.map((id) => ({ id })));
  const updateMany = vi.fn(async () => ({ count: 1 }));
  const upsert = vi.fn(async () => ({}));
  const transaction = {
    $queryRaw: vi.fn(async () => [{ id: claim.job.caseId }]),
    researchJob: { findFirst },
    legalDocument: { findMany },
    caseLegalDocument: { updateMany, upsert },
  };
  const prisma = {
    $transaction: async (operation: (client: typeof transaction) => Promise<unknown>) => operation(transaction),
  };
  return {
    repository: new PrismaLegalDocumentRepository(prisma as never),
    findFirst,
    findMany,
    updateMany,
    upsert,
    documentIds,
  };
}

describe("PrismaLegalDocumentRepository corpus case links", () => {
  it("links each eligible document once using its best retrieval score", async () => {
    const fixture = linkHarness();
    const [first, second] = fixture.documentIds;

    await expect(fixture.repository.linkCorpusSelection({
      claim,
      evidence: [
        evidence(first!, "40000000-0000-4000-8000-000000000001", 0.8),
        evidence(first!, "40000000-0000-4000-8000-000000000002", 0.9),
        evidence(second!, "40000000-0000-4000-8000-000000000003", 0.7),
      ],
    })).resolves.toBe(2);

    expect(fixture.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: claim.job.id,
        caseId: claim.job.caseId,
        userId: claim.job.userId,
        status: "RUNNING",
        leaseToken: claim.leaseToken,
        attemptHistory: { some: { id: claim.attemptId, status: "RUNNING" } },
      }),
    }));
    expect(fixture.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { selected: false },
    }));
    expect(fixture.upsert).toHaveBeenCalledTimes(2);
    expect(fixture.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ documentId: first, retrievalScore: 0.9 }),
    }));
  });

  it("writes nothing when the research claim is not owned and live", async () => {
    const fixture = linkHarness(false);

    await expect(fixture.repository.linkCorpusSelection({
      claim,
      evidence: [evidence(fixture.documentIds[0]!, "40000000-0000-4000-8000-000000000001", 0.8)],
    })).rejects.toMatchObject({ code: "RESEARCH_LEASE_LOST" });

    expect(fixture.findMany).not.toHaveBeenCalled();
    expect(fixture.updateMany).not.toHaveBeenCalled();
    expect(fixture.upsert).not.toHaveBeenCalled();
  });
});


function retiredAttemptHarness(caseOwned = true) {
  let writes = 0;
  const transaction = {
    $queryRaw: async () => caseOwned ? [{ id: claim.job.caseId }] : [],
    researchQuery: {
      findFirst: async (query: { where: { researchAttempt: { status?: string; researchJob: { status?: string } } } }) => {
        const attempt = query.where.researchAttempt;
        return attempt.status === "RUNNING" && attempt.researchJob.status === "RUNNING"
          ? null : { id: "query-id", researchAttemptId: claim.attemptId };
      },
    },
    legalDocument: {
      upsert: async () => { writes += 1; return documentRecord(); },
      update: async () => documentRecord(),
    },
    researchQueryDocument: {
      upsert: async () => ({}),
      count: async () => 1,
      findUnique: async () => null,
      findMany: async () => [],
    },
    caseLegalDocument: {
      findUnique: async () => null,
      findMany: async () => [],
      upsert: async () => { writes += 1; return {}; },
      updateMany: async () => { writes += 1; return { count: 1 }; },
    },
    researchAttempt: {
      findFirst: async (query: { where: { status?: string; researchJob: { status?: string } } }) =>
        query.where.status === "RUNNING" && query.where.researchJob.status === "RUNNING"
          ? null : { id: claim.attemptId },
    },
  };
  const prisma = {
    $transaction: async (operation: (client: typeof transaction) => Promise<unknown>) => operation(transaction),
  };
  return { repository: new PrismaLegalDocumentRepository(prisma as never), writes: () => writes };
}

describe("PrismaLegalDocumentRepository revision fencing", () => {
  it("rejects search writes from an attempt cancelled by profile revision", async () => {
    const fixture = retiredAttemptHarness();
    await expect(fixture.repository.upsertSearchHit({
      userId: claim.job.userId,
      caseId: claim.job.caseId,
      researchJobId: claim.job.id,
      researchQueryId: "query-id",
      rank: 1,
      document: { ...input(), snippet: "A search hit" },
    })).rejects.toThrow("RESEARCH_QUERY_NOT_OWNED");
    expect(fixture.writes()).toBe(0);
  });

  it("does not replace current selections using a retired attempt", async () => {
    const fixture = retiredAttemptHarness();
    await expect(fixture.repository.selectCandidates({
      userId: claim.job.userId,
      caseId: claim.job.caseId,
      researchJobId: claim.job.id,
      researchAttemptId: claim.attemptId,
      limit: 5,
    })).rejects.toThrow("RESEARCH_ATTEMPT_NOT_OWNED");
    expect(fixture.writes()).toBe(0);
  });

  it("does not mutate corpus links after the owned case disappears", async () => {
    const fixture = linkHarness();
    // Simulate a row disappearing before the transaction can obtain its case lock.
    const prisma = {
      $transaction: async (operation: (client: unknown) => Promise<unknown>) => operation({
        $queryRaw: async () => [],
        researchJob: { findFirst: async () => ({ id: claim.job.id }) },
        legalDocument: { findMany: fixture.findMany },
        caseLegalDocument: { updateMany: fixture.updateMany, upsert: fixture.upsert },
      }),
    };
    const repository = new PrismaLegalDocumentRepository(prisma as never);
    await expect(repository.linkCorpusSelection({ claim, evidence: [] }))
      .rejects.toMatchObject({ code: "RESEARCH_LEASE_LOST" });
    expect(fixture.updateMany).not.toHaveBeenCalled();
  });
});
