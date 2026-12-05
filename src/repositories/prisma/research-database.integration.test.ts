import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import {
  CaseStatus,
  LegalDocumentVisibility,
  LegalSourceProvider,
} from "@/generated/prisma/enums";
import { PrismaVectorRepository } from "@/repositories/prisma/vector-repository";
import { PrismaLegalDocumentRepository } from "@/repositories/prisma/legal-document-repository";
import { PrismaResearchRepository } from "@/repositories/prisma/research-repository";
import { LegalResearchService } from "@/services/legal-research-service";
import { ResearchJobService } from "@/services/research-job-service";
import { ResearchQueryService } from "@/services/research-query-service";

const enabled = process.env.RUN_DATABASE_INTEGRATION === "1";
const rlsRoleEnabled = process.env.RUN_RLS_INTEGRATION === "1";
const databaseUrl = process.env.DATABASE_URL ?? "postgresql://invalid/invalid";
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const ids = {
  user: "90000000-0000-4000-8000-000000000001",
  otherUser: "90000000-0000-4000-8000-000000000002",
  case: "90000000-0000-4000-8000-000000000003",
  job: "90000000-0000-4000-8000-000000000004",
  flowCase: "90000000-0000-4000-8000-000000000013",
};
const unit = (index: number) => Array.from({ length: 384 }, (_, current) => current === index ? 1 : 0);

describe.skipIf(!enabled)("Milestone 2 PostgreSQL + pgvector integration", () => {
  beforeAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: [ids.case, ids.flowCase] } } });
    await prisma.legalDocument.deleteMany({
      where: { OR: [
        { providerDocumentId: { startsWith: "m2-" } },
        { providerDocumentId: "92001" },
      ] },
    });
  }, 30_000);

  afterAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: [ids.case, ids.flowCase] } } });
    await prisma.legalDocument.deleteMany({
      where: { OR: [
        { providerDocumentId: { startsWith: "m2-" } },
        { providerDocumentId: "92001" },
      ] },
    });
    await prisma.$disconnect();
  }, 30_000);

  it("enforces canonical identity, excludes non-public corpus rows, executes cosine retrieval, and preserves shared documents after case deletion", async () => {
    await prisma.case.create({
      data: {
        id: ids.case,
        userId: ids.user,
        title: "Vector integration case",
        status: CaseStatus.RESEARCHING,
        profile: { create: { completenessScore: 0.9 } },
        researchJob: {
          create: {
            id: ids.job,
            userId: ids.user,
            status: "RUNNING",
            attempts: 1,
            leaseToken: "90000000-0000-4000-8000-000000000005",
            leaseExpiresAt: new Date(Date.now() + 60_000),
          },
        },
      },
    });
    const documents = await Promise.all(
      ["PUBLIC", "PUBLIC", "UNKNOWN", "RESTRICTED"].map((visibility, index) =>
        prisma.legalDocument.create({
          data: {
            sourceProvider: LegalSourceProvider.INDIAN_KANOON,
            providerDocumentId: `m2-integration-${index}`,
            canonicalUrl: `https://indiankanoon.org/doc/${91000 + index}/`,
            title: `Integration judgment ${index}`,
            visibility: LegalDocumentVisibility[visibility as keyof typeof LegalDocumentVisibility],
          },
        }),
      ),
    );
    await expect(prisma.legalDocument.create({
      data: {
        sourceProvider: LegalSourceProvider.INDIAN_KANOON,
        providerDocumentId: "m2-integration-0",
        canonicalUrl: "https://indiankanoon.org/doc/duplicate/",
        title: "Duplicate",
      },
    })).rejects.toThrow();

    const vectors = new PrismaVectorRepository(prisma);
    for (const [index, document] of documents.entries()) {
      await prisma.caseLegalDocument.create({
        data: {
          caseId: ids.case,
          documentId: document.id,
          researchJobId: ids.job,
          selected: true,
        },
      });
      await vectors.replaceChunks({
        documentId: document.id,
        documentContentHash: String(index).repeat(64),
        rawContent: `<p>Integration passage ${index}</p>`,
        normalizedContent: `Integration passage ${index}`,
        visibility: document.visibility,
        chunks: [{
          chunkIndex: 0,
          content: `Integration passage ${index}`,
          contentHash: String(index + 4).repeat(64),
          charStart: 0,
          charEnd: 21,
          paragraphStart: 0,
          paragraphEnd: 0,
          heading: null,
          embeddingModel: "Xenova/bge-small-en-v1.5",
          embedding: index === 0 ? unit(0) : index === 1 ? unit(1) : unit(0),
        }],
      });
    }
    const legalDocuments = new PrismaLegalDocumentRepository(prisma);
    await legalDocuments.markIngestionFailed(documents[0]!.id);
    expect((await prisma.legalDocument.findUniqueOrThrow({
      where: { id: documents[0]!.id },
    })).ingestionStatus).toBe("INGESTED");
    await vectors.replaceChunks({
      documentId: documents[3]!.id,
      documentContentHash: "3".repeat(64),
      rawContent: "<p>Integration passage 3</p>",
      normalizedContent: "Integration passage 3",
      visibility: "PUBLIC",
      chunks: [{
        chunkIndex: 0,
        content: "Integration passage 3",
        contentHash: "7".repeat(64),
        charStart: 0,
        charEnd: 21,
        paragraphStart: 0,
        paragraphEnd: 0,
        heading: null,
        embeddingModel: "Xenova/bge-small-en-v1.5",
        embedding: unit(0),
      }],
    });
    expect((await prisma.legalDocument.findUniqueOrThrow({
      where: { id: documents[3]!.id },
    })).visibility).toBe("RESTRICTED");

    const evidence = await vectors.retrieveForCase({
      userId: ids.user,
      caseId: ids.case,
      queryEmbedding: unit(0),
      topK: 10,
    });
    expect(evidence.map(({ providerDocumentId }) => providerDocumentId)).toEqual([
      "m2-integration-0",
      "m2-integration-1",
    ]);
    expect(evidence[0]!.semanticScore).toBeGreaterThan(evidence[1]!.semanticScore);
    const sharedCorpusEvidence = await vectors.retrievePublicCorpus({
      queryEmbedding: unit(0),
      topK: 10,
    });
    expect(sharedCorpusEvidence.map(({ providerDocumentId }) => providerDocumentId))
      .toEqual(expect.arrayContaining(["m2-integration-0", "m2-integration-1"]));
    expect(sharedCorpusEvidence.map(({ providerDocumentId }) => providerDocumentId))
      .not.toContain("m2-integration-2");
    expect(sharedCorpusEvidence.map(({ providerDocumentId }) => providerDocumentId))
      .not.toContain("m2-integration-3");
    await expect(vectors.retrieveForCase({
      userId: ids.otherUser,
      caseId: ids.case,
      queryEmbedding: unit(0),
      topK: 10,
    })).resolves.toEqual([]);

    const rls = await prisma.$queryRaw<Array<{ relname: string; relrowsecurity: boolean }>>`
      SELECT relname, relrowsecurity
      FROM pg_class
      WHERE relname IN ('LegalDocument', 'LegalDocumentChunk', 'ResearchJob')
      ORDER BY relname
    `;
    expect(rls).toEqual([
      { relname: "LegalDocument", relrowsecurity: true },
      { relname: "LegalDocumentChunk", relrowsecurity: true },
      { relname: "ResearchJob", relrowsecurity: true },
    ]);
    if (rlsRoleEnabled) {
      await prisma.$executeRaw`
        DO $$ BEGIN
          CREATE ROLE m2_authenticated_test NOLOGIN;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$
      `;
      await prisma.$executeRaw`
        GRANT USAGE ON SCHEMA public, auth TO m2_authenticated_test
      `;
      await prisma.$executeRaw`
        GRANT SELECT ON "ResearchJob", "LegalDocument", "LegalDocumentChunk"
        TO m2_authenticated_test
      `;
      const rlsVisibility = await prisma.$transaction(async (transaction) => {
        await transaction.$executeRaw`SET LOCAL ROLE m2_authenticated_test`;
        await transaction.$executeRaw`
          SELECT set_config('request.jwt.claim.sub', ${ids.user}, true)
        `;
        const [ownedJobs, corpus, chunks] = await Promise.all([
          transaction.$queryRaw<Array<{ count: number }>>`
            SELECT count(*)::int AS count FROM "ResearchJob"
          `,
          transaction.$queryRaw<Array<{ count: number }>>`
            SELECT count(*)::int AS count FROM "LegalDocument"
          `,
          transaction.$queryRaw<Array<{ count: number }>>`
            SELECT count(*)::int AS count FROM "LegalDocumentChunk"
          `,
        ]);
        return {
          ownedJobs: ownedJobs[0]!.count,
          corpus: corpus[0]!.count,
          chunks: chunks[0]!.count,
        };
      });
      expect(rlsVisibility).toEqual({ ownedJobs: 1, corpus: 0, chunks: 0 });
    }

    await prisma.case.delete({ where: { id: ids.case } });
    expect(await prisma.legalDocument.count({
      where: { providerDocumentId: { startsWith: "m2-integration-" } },
    })).toBe(4);
  }, 30_000);

  it("executes the complete READY_FOR_RESEARCH to RESEARCH_COMPLETE pipeline with durable evidence", async () => {
    const caseId = ids.flowCase;
    const userId = "90000000-0000-4000-8000-000000000014";
    await prisma.case.create({
      data: {
        id: caseId,
        userId,
        title: "Complete research flow",
        status: CaseStatus.READY_FOR_RESEARCH,
        profile: {
          create: {
            issue: "Wrongful termination",
            issueConfidence: 0.9,
            jurisdiction: "Delhi",
            jurisdictionConfidence: 0.9,
            facts: "Dismissed without a hearing.",
            factsConfidence: 0.9,
            desiredOutcome: "Compensation",
            desiredOutcomeConfidence: 0.9,
            completenessScore: 0.9,
          },
        },
      },
    });
    const research = new PrismaResearchRepository(prisma);
    const jobs = new ResearchJobService(research, 0.8, 300);
    const vectors = new PrismaVectorRepository(prisma);
    const legalDocuments = new PrismaLegalDocumentRepository(prisma);
    const seeded = await legalDocuments.upsertCorpusDocumentMetadata({
      sourceProvider: "INDIAN_KANOON",
      providerDocumentId: "92001",
      title: "Worker v. Employer",
      canonicalUrl: "https://indiankanoon.org/doc/92001/",
      court: "Delhi High Court",
      decisionDate: new Date("2020-01-01T00:00:00.000Z"),
      citation: "2020 DHC 1",
      caseNumber: null,
      visibility: "PUBLIC",
      proceedingStatus: "UNKNOWN",
      judges: ["Justice Example"],
      statutes: ["Industrial Disputes Act"],
    });
    await vectors.replaceChunks({
      documentId: seeded.id,
      documentContentHash: "9".repeat(64),
      rawContent: "<p>Dismissal without a hearing violated natural justice.</p>",
      normalizedContent: "Dismissal without a hearing violated natural justice.",
      visibility: "PUBLIC",
      chunks: [{
        chunkIndex: 0,
        content: "Dismissal without a hearing violated natural justice.",
        contentHash: "8".repeat(64),
        charStart: 0,
        charEnd: 55,
        paragraphStart: 0,
        paragraphEnd: 0,
        heading: null,
        embeddingModel: "Xenova/bge-small-en-v1.5",
        embedding: unit(10),
      }],
    });
    const structured = {
      generateStructured: async <T,>(input: { schema: { parse(value: unknown): T } }) => input.schema.parse({
        queries: [
          { query: "wrongful termination Delhi", purpose: "issue" },
          { query: "natural justice dismissal India", purpose: "principle" },
          { query: "employment compensation Delhi", purpose: "remedy" },
        ],
        keywords: ["wrongful termination"],
        statutes: ["Industrial Disputes Act"],
      }),
    };
    const service = new LegalResearchService({
      researchSourceMode: "preloaded_corpus",
      jobs,
      research,
      queryGenerator: new ResearchQueryService(structured),
      legalDocuments,
      embeddings: {
        model: "Xenova/bge-small-en-v1.5",
        dimensions: 384,
        embedDocuments: async (texts) => texts.map(() => unit(0)),
        embedQuery: async () => unit(10),
        embedQueries: async (texts) => texts.map(() => unit(10)),
      },
      vectors,
      config: {
        searchConcurrency: 2,
        fetchConcurrency: 2,
        resultsPerQuery: 5,
        selectedDocumentLimit: 8,
        embeddingBatchSize: 8,
        chunkMaxChars: 1_800,
        chunkOverlapChars: 200,
        retrievalTopK: 1,
        useHybridRetrieval: false,
        hybridSemanticWeight: 1.0,
        hybridLexicalWeight: 1.0,
      },
      logger: { info() {}, error() {} },
    });

    const job = await jobs.start(userId, caseId);
    expect(job.status).toBe("PENDING");
    await expect(service.runJob(job.id)).resolves.toEqual({
      outcome: "COMPLETED",
      evidenceCount: 1,
    });
    await expect(service.runJob(job.id)).resolves.toEqual({ outcome: "NOT_CLAIMED" });

    const completedCase = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    expect(completedCase.status).toBe(CaseStatus.RESEARCH_COMPLETE);
    const view = await research.getViewOwned(userId, caseId);
    expect(view?.queries).toHaveLength(3);
    expect(view?.result).toMatchObject({
      queryCount: 3,
      selectedDocumentCount: 1,
      evidenceCount: 1,
      documents: [expect.objectContaining({ providerDocumentId: "92001" })],
    });
    const trace = await prisma.researchEvidence.findFirst({
      where: { researchResult: { caseId } },
      include: { chunk: { include: { document: true } } },
    });
    expect(trace?.chunk.document.providerDocumentId).toBe("92001");
  }, 30_000);
});
