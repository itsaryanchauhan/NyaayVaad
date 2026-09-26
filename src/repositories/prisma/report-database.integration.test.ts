import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import type { ReportProvider } from "@/ai/interfaces/report-provider";
import { AppError } from "@/domain/errors";
import type { StructuredLegalReport } from "@/domain/report";
import { PrismaClient } from "@/generated/prisma/client";
import { CaseStatus } from "@/generated/prisma/enums";
import { PrismaReportRepository } from "@/repositories/prisma/report-repository";
import { ClaimVerificationService } from "@/services/claim-verification-service";
import { EvidencePreparationService } from "@/services/evidence-preparation-service";
import { LegalReportService } from "@/services/legal-report-service";
import { ReportJobService } from "@/services/report-job-service";

const enabled = process.env.RUN_DATABASE_INTEGRATION === "1";
const databaseUrl = process.env.DATABASE_URL ?? "postgresql://invalid/invalid";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const ids = {
  user: "93000000-0000-4000-8000-000000000001",
  otherUser: "93000000-0000-4000-8000-000000000002",
  case: "93000000-0000-4000-8000-000000000003",
  staleCase: "93000000-0000-4000-8000-000000000004",
};

function generatedReport(): StructuredLegalReport {
  const sectionKeys = [
    "CASE_OVERVIEW", "FACTS", "LEGAL_ISSUES", "APPLICABLE_LAW",
    "PRECEDENTS", "ANALYSIS", "NEXT_STEPS", "LIMITATIONS",
  ] as const;
  return {
    title: "Persisted verified report",
    claims: [{
      id: "claim-1",
      basis: "LEGAL_AUTHORITY",
      text: "The authority states that a hearing was required.",
      critical: true,
      evidenceIds: ["E1"],
      profileFields: [],
      quote: { text: "hearing was required", evidenceId: "E1" },
    }],
    sections: sectionKeys.map((key) => ({
      key,
      heading: key.replaceAll("_", " "),
      blocks: [{
        kind: key === "LIMITATIONS" ? "BULLET" : "PARAGRAPH",
        text: key === "LIMITATIONS" ? "Only retrieved public material was considered." : "The authority states that a hearing was required.",
        claimIds: key === "LIMITATIONS" ? [] : ["claim-1"],
      }],
    })),
    limitations: ["Only retrieved public material was considered."],
  };
}

const reportProvider: ReportProvider = {
  provider: "gemini-mock",
  model: "gemini-mock-report",
  generateReport: async () => ({
    report: generatedReport(),
    usage: { inputTokens: 120, outputTokens: 80 },
  }),
};

const verificationProvider: ClaimVerificationProvider = {
  provider: "gemini-mock",
  model: "gemini-mock-verifier",
  verify: async ({ claim }) => ({
    status: "SUPPORTED",
    reason: "The persisted excerpt directly supports the proposition.",
    supportingEvidenceIds: claim.evidenceIds,
  }),
};

async function seedCompletedResearch(caseId: string, suffix: string) {
  const researchJobId = `93000000-0000-4000-8100-0000000000${suffix}`;
  const document = await prisma.legalDocument.create({
    data: {
      sourceProvider: "INDIAN_KANOON",
      providerDocumentId: `m3-${suffix}`,
      canonicalUrl: `https://indiankanoon.org/doc/93${suffix}/`,
      visibility: "PUBLIC",
      ingestionStatus: "INGESTED",
      title: `Worker ${suffix} v Employer`,
      court: "Delhi High Court",
      citation: `2026 M3 ${suffix}`,
      contentHash: suffix.repeat(64).slice(0, 64),
      rawContent: "<p>A hearing was required before dismissal.</p>",
      normalizedContent: "A hearing was required before dismissal.",
    },
  });
  const legalCase = await prisma.case.create({
    data: {
      id: caseId,
      userId: ids.user,
      title: `Report integration ${suffix}`,
      status: CaseStatus.RESEARCH_COMPLETE,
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
      researchJob: {
        create: {
          id: researchJobId,
          userId: ids.user,
          status: "COMPLETED",
          attempts: 1,
          stage: "COMPLETED",
          completedAt: new Date(),
        },
      },
    },
  });
  await prisma.caseLegalDocument.create({
    data: {
      caseId,
      documentId: document.id,
      researchJobId,
      selected: true,
    },
  });
  const chunk = await prisma.legalDocumentChunk.create({
    data: {
      documentId: document.id,
      documentContentHash: suffix.repeat(64).slice(0, 64),
      chunkIndex: 0,
      content: "The court held that a hearing was required before dismissal.",
      contentHash: `${suffix}a`.repeat(64).slice(0, 64),
      charStart: 0,
      charEnd: 62,
      paragraphStart: 0,
      paragraphEnd: 0,
      embeddingModel: "Xenova/bge-small-en-v1.5",
    },
  });
  const result = await prisma.researchResult.create({
    data: {
      researchJobId,
      caseId,
      queryCount: 3,
      candidateDocumentCount: 1,
      selectedDocumentCount: 1,
      evidenceCount: 1,
      keywords: ["hearing"],
      statutes: ["Industrial Disputes Act"],
      evidence: { create: { chunkId: chunk.id, rank: 1, semanticScore: 0.91 } },
    },
  });
  return { legalCase, document, chunk, result };
}

function services() {
  const repository = new PrismaReportRepository(prisma);
  const jobs = new ReportJobService(
    repository,
    "gemini-mock",
    reportProvider.model,
    verificationProvider.model,
    300,
  );
  const reports = new LegalReportService({
    jobs,
    reports: repository,
    evidencePreparation: new EvidencePreparationService(repository, {
      maxCharacters: 10_000,
      maxItems: 5,
      perDocument: 2,
    }),
    reportProvider,
    verification: new ClaimVerificationService(verificationProvider),
    maxRepairAttempts: 1,
    logger: { info() {}, error() {} },
  });
  return { repository, jobs, reports };
}

describe.skipIf(!enabled)("Milestone 3 PostgreSQL report integration", () => {
  beforeAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: [ids.case, ids.staleCase] } } });
    await prisma.legalDocument.deleteMany({ where: { providerDocumentId: { startsWith: "m3-" } } });
  });

  afterAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: [ids.case, ids.staleCase] } } });
    await prisma.legalDocument.deleteMany({ where: { providerDocumentId: { startsWith: "m3-" } } });
    await prisma.$disconnect();
  });

  it("executes RESEARCH_COMPLETE to REPORT_COMPLETE with traceable citations and immutable versions", async () => {
    const seeded = await seedCompletedResearch(ids.case, "11");
    const { repository, jobs, reports } = services();

    const job = await jobs.start(ids.user, ids.case);
    await expect(reports.runJob(job.id)).resolves.toEqual({
      outcome: "COMPLETED",
      reportId: expect.any(String),
      version: 1,
    });
    await expect(reports.runJob(job.id)).resolves.toEqual({ outcome: "NOT_CLAIMED" });

    const first = await repository.getViewOwned(ids.user, ids.case);
    expect(first?.caseStatus).toBe("REPORT_COMPLETE");
    expect(first?.latestReport?.claims[0]?.citations[0]).toMatchObject({
      chunkId: seeded.chunk.id,
      documentId: seeded.document.id,
      providerDocumentId: "m3-11",
      sourceUrl: "https://indiankanoon.org/doc/9311/",
    });
    const firstReportId = first!.latestReport!.id;

    await jobs.regenerate(ids.user, ids.case);
    await expect(reports.runJob(job.id)).resolves.toMatchObject({ outcome: "COMPLETED", version: 2 });
    const second = await repository.getViewOwned(ids.user, ids.case);
    expect(second?.versions.map(({ version }) => version)).toEqual([2, 1]);
    expect(second?.latestReport?.version).toBe(2);
    expect((await repository.getReportOwned(ids.user, ids.case, firstReportId))?.isCurrent).toBe(false);
    await expect(repository.getReportOwned(ids.otherUser, ids.case, firstReportId)).resolves.toBeNull();

    await jobs.regenerate(ids.user, ids.case);
    const failing = new LegalReportService({
      jobs,
      reports: repository,
      evidencePreparation: new EvidencePreparationService(repository, {
        maxCharacters: 10_000, maxItems: 5, perDocument: 2,
      }),
      reportProvider: {
        ...reportProvider,
        generateReport: async () => {
          throw new AppError("PROVIDER_FAILURE", "Safe provider failure.", 502, true);
        },
      },
      verification: new ClaimVerificationService(verificationProvider),
      maxRepairAttempts: 1,
      logger: { info() {}, error() {} },
    });
    await expect(failing.runJob(job.id)).resolves.toEqual({ outcome: "FAILED" });
    const afterFailure = await repository.getViewOwned(ids.user, ids.case);
    expect(afterFailure?.caseStatus).toBe("REPORT_FAILED");
    expect(afterFailure?.latestReport?.version).toBe(2);
    expect(afterFailure?.versions).toHaveLength(2);
  });

  it("recovers an expired RUNNING lease through PENDING and preserves attempt history", async () => {
    await seedCompletedResearch(ids.staleCase, "12");
    const { jobs } = services();
    const job = await jobs.start(ids.user, ids.staleCase);
    const duplicateClaims = await Promise.all([
      jobs.claimForRun(job.id),
      jobs.claimForRun(job.id),
    ]);
    expect(duplicateClaims.filter(({ claimed }) => claimed)).toHaveLength(1);
    await prisma.reportJob.update({
      where: { id: job.id },
      data: { leaseExpiresAt: new Date("2000-01-01T00:00:00.000Z") },
    });
    await expect(jobs.recover(ids.user, ids.staleCase)).resolves.toMatchObject({ status: "PENDING" });
    const attempts = await prisma.reportAttempt.findMany({ where: { reportJobId: job.id } });
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ status: "FAILED", errorCategory: "LEASE_EXPIRED" });
    await expect(jobs.claimForRun(job.id)).resolves.toMatchObject({ claimed: true });
  });

  it("enforces report RLS for an authenticated non-superuser and keeps corpus default-deny", async () => {
    await prisma.$executeRaw`
      DO $$ BEGIN CREATE ROLE m3_authenticated_test NOLOGIN;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `;
    await prisma.$executeRaw`GRANT USAGE ON SCHEMA public, auth TO m3_authenticated_test`;
    await prisma.$executeRaw`
      GRANT SELECT ON "Case", "ReportJob", "ReportAttempt", "ReportAttemptEvidence",
      "LegalReport", "ReportSection", "ReportContentBlock", "ReportClaim",
      "ReportBlockClaim", "ReportCitation", "ResearchEvidence", "ResearchResult",
      "LegalDocument", "LegalDocumentChunk" TO m3_authenticated_test
    `;
    const visible = await prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`SET LOCAL ROLE m3_authenticated_test`;
      await transaction.$executeRaw`SELECT set_config('request.jwt.claim.sub', ${ids.user}, true)`;
      const [reports, claims, corpus] = await Promise.all([
        transaction.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM "LegalReport"`,
        transaction.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM "ReportClaim"`,
        transaction.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM "LegalDocument"`,
      ]);
      return { reports: reports[0]!.count, claims: claims[0]!.count, corpus: corpus[0]!.count };
    });
    expect(visible.reports).toBe(2);
    expect(visible.claims).toBe(2);
    expect(visible.corpus).toBe(0);

    const otherVisible = await prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`SET LOCAL ROLE m3_authenticated_test`;
      await transaction.$executeRaw`SELECT set_config('request.jwt.claim.sub', ${ids.otherUser}, true)`;
      return transaction.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM "LegalReport"`;
    });
    expect(otherVisible[0]!.count).toBe(0);
  });
});
