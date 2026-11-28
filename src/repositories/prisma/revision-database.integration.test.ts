import { randomUUID } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";
import { describe, expect, it } from "vitest";

import { hashIntakeProfile } from "@/domain/intake-review";
import { reportSectionKeySchema, structuredLegalReportSchema } from "@/domain/report";
import { PrismaClient } from "@/generated/prisma/client";
import type { ReportClaim, ResearchClaim, RetrievedEvidence } from "@/repositories/contracts";
import { PrismaCaseRepository } from "@/repositories/prisma/case-repository";
import { PrismaReportRepository } from "@/repositories/prisma/report-repository";
import { PrismaResearchRepository } from "@/repositories/prisma/research-repository";
import { CaseConfirmationService } from "@/services/case-confirmation-service";
import { EvidencePreparationService } from "@/services/evidence-preparation-service";
import { ReportJobService } from "@/services/report-job-service";
import { ResearchJobService } from "@/services/research-job-service";

// Database integrity only: synthetic text and manual verification fixtures. No AI,
// search, embedding, auth-user creation, or changes to existing cases/documents.
// Run only after both revision migrations have been deployed to the target DB.
describe.skipIf(process.env.RUN_REVISION_DATABASE_INTEGRATION !== "1")("revision database integration", () => {
  it("retains v1 evidence and citations while new intake produces an immutable research revision and report v2", async () => {
    const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Revision integration requires DIRECT_URL or DATABASE_URL.");
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    const userId = randomUUID();
    const caseId = randomUUID();
    const documentId = randomUUID();
    const chunkIds = [randomUUID(), randomUUID()] as const;
    const content = ["Synthetic fixture: the first notice was acknowledged.", "Synthetic fixture: the revised notice includes the disputed bonus."] as const;
    const providerDocumentId = `revision-test-${documentId}`;
    const sourceUrl = `https://indiankanoon.org/doc/${providerDocumentId}/`;
    const cases = new PrismaCaseRepository(prisma);
    const research = new PrismaResearchRepository(prisma);
    const reports = new PrismaReportRepository(prisma);
    const confirmation = new CaseConfirmationService(cases, 0.8);
    const researchJobs = new ResearchJobService(research, 0.8, 600);
    const reportJobs = new ReportJobService(reports, "synthetic-integrity-fixture", "none", "none", 600);
    const preparation = new EvidencePreparationService(reports, { maxCharacters: 10_000, maxItems: 5, perDocument: 2 });
    const profile1 = {
      issue: "Synthetic wage dispute", issueConfidence: 1, jurisdiction: "Delhi", jurisdictionConfidence: 1,
      facts: "The synthetic employer acknowledged the first notice.", factsConfidence: 1,
      desiredOutcome: "Recover unpaid wages", desiredOutcomeConfidence: 1, completenessScore: 1,
    };
    const profile2 = { ...profile1, facts: "The synthetic employer acknowledged notice; a bonus is also disputed." };
    const completeResearch = (claim: ResearchClaim, index: 0 | 1) => {
      const evidence: RetrievedEvidence = {
        chunkId: chunkIds[index], documentId, content: content[index], semanticScore: 0.9,
        sourceProvider: "INDIAN_KANOON", providerDocumentId, canonicalUrl: sourceUrl,
        title: "Synthetic revision integrity fixture", court: null, decisionDate: null, citation: null, caseNumber: null,
        chunkIndex: index, heading: null, charStart: 0, charEnd: content[index].length, paragraphStart: 1, paragraphEnd: 1,
      };
      return research.complete({ claim, queryCount: 1, candidateDocumentCount: 1, selectedDocumentCount: 1,
        keywords: ["synthetic notice"], statutes: [], evidence: [evidence], completedAt: new Date() });
    };
    const prepareCompletion = async (claim: ReportClaim) => {
      const prepared = await preparation.prepare(claim);
      const first = prepared.input.evidence[0];
      if (!first) throw new Error("Expected synthetic evidence.");
      const report = structuredLegalReportSchema.parse({
        title: "Synthetic integrity report", claims: [{ id: "claim-1", basis: "LEGAL_AUTHORITY", text: first.content,
          critical: true, evidenceIds: [first.evidenceId], profileFields: [], quote: null }],
        sections: reportSectionKeySchema.options.map((key) => ({ key, heading: key,
          blocks: [{ kind: "PARAGRAPH", text: key === "LIMITATIONS" ? "Synthetic database fixture only." : first.content,
            claimIds: key === "LIMITATIONS" ? [] : ["claim-1"] }] })),
        limitations: ["Synthetic database fixture only."],
      });
      return { claim, report, verifications: [{ claimId: "claim-1", status: "SUPPORTED" as const,
        reason: "Manual synthetic fixture verdict for database integrity; no AI verification was performed.", supportingEvidenceIds: [first.evidenceId] }],
        snapshotHash: prepared.snapshotHash, usage: { inputTokens: null, outputTokens: null },
        promptVersion: "synthetic-integrity-test", rendererVersion: "synthetic-integrity-test", completedAt: new Date() };
    };

    try {
      await prisma.case.create({ data: { id: caseId, userId, title: `Revision integration ${caseId}`, profile: { create: profile1 } } });
      await prisma.legalDocument.create({ data: {
        id: documentId, sourceProvider: "INDIAN_KANOON", providerDocumentId, canonicalUrl: sourceUrl,
        visibility: "PUBLIC", proceedingStatus: "DECIDED", ingestionStatus: "INGESTED", title: "Synthetic revision integrity fixture",
        chunks: { create: chunkIds.map((id, index) => ({ id, documentContentHash: documentId, chunkIndex: index,
          content: content[index]!, contentHash: id, charStart: 0, charEnd: content[index]!.length,
          paragraphStart: 1, paragraphEnd: 1, embeddingModel: "synthetic-no-embedding" })) },
      } });
      await confirmation.confirm(userId, caseId, { profileHash: hashIntakeProfile(profile1), clientRequestId: randomUUID() });
      const job1 = await researchJobs.start(userId, caseId);
      await prisma.caseLegalDocument.create({ data: { caseId, documentId, researchJobId: job1.id, selected: true } });
      const run1 = await researchJobs.claimForRun(job1.id);
      if (!run1.claimed) throw new Error("First research claim was not acquired.");
      expect(await completeResearch(run1.claim, 0)).toBe(true);
      const result1 = await prisma.researchResult.findFirstOrThrow({ where: { caseId, isCurrent: true }, include: { evidence: true } });
      expect(result1.caseProfileHash).toBe(hashIntakeProfile(profile1));
      const reportJob1 = await reportJobs.start(userId, caseId);
      const reportRun1 = await reportJobs.claimForRun(reportJob1.id);
      if (!reportRun1.claimed) throw new Error("First report claim was not acquired.");
      expect(reportRun1.claim.researchResultId).toBe(result1.id);
      const v1 = await reports.complete(await prepareCompletion(reportRun1.claim));
      expect(v1).toMatchObject({ completed: true, version: 1 });
      if (!v1.reportId) throw new Error("First report id was not returned.");
      const oldReport = await reportJobs.getReport(userId, caseId, v1.reportId);
      const oldCitations = oldReport.claims.flatMap((claim) => claim.citations);
      expect(oldCitations).toHaveLength(1);
      expect(oldCitations[0]).toMatchObject({ researchEvidenceId: result1.evidence[0]!.id, chunkId: chunkIds[0], excerpt: content[0] });

      await cases.updateProfileAndStatusOwned(userId, caseId, profile2, "REPORT_COMPLETE", hashIntakeProfile(profile1));
      const reopened = await cases.findOwnedById(userId, caseId);
      expect(reopened).toMatchObject({ status: "INTAKE", profile: { confirmedAt: null, confirmedHash: null } });
      expect(await prisma.researchResult.findUniqueOrThrow({ where: { id: result1.id } })).toMatchObject({ isCurrent: false });
      expect((await reportJobs.getReport(userId, caseId, v1.reportId)).stale).toBe(true);
      await expect(reportJobs.start(userId, caseId)).rejects.toMatchObject({ code: "CASE_NOT_READY" });
      await expect(reportJobs.retry(userId, caseId)).rejects.toMatchObject({ status: 409 });
      await expect(reportJobs.regenerate(userId, caseId)).rejects.toMatchObject({ status: 409 });
      await expect(researchJobs.start(userId, caseId)).rejects.toMatchObject({ code: "CASE_NOT_READY" });

      await confirmation.confirm(userId, caseId, { profileHash: hashIntakeProfile(profile2), clientRequestId: randomUUID() });
      const job2 = await researchJobs.start(userId, caseId);
      expect(job2).toMatchObject({ id: job1.id, status: "PENDING" });
      const run2 = await researchJobs.claimForRun(job2.id);
      if (!run2.claimed) throw new Error("Second research claim was not acquired.");
      expect(run2.claim.attemptId).not.toBe(run1.claim.attemptId);
      expect(await completeResearch(run2.claim, 1)).toBe(true);
      const result2 = await prisma.researchResult.findFirstOrThrow({ where: { caseId, isCurrent: true } });
      expect(result2.id).not.toBe(result1.id);
      expect(result2).toMatchObject({ caseProfileHash: hashIntakeProfile(profile2), researchAttemptId: run2.claim.attemptId });
      expect(await prisma.researchResult.count({ where: { caseId } })).toBe(2);
      expect(await prisma.researchEvidence.findMany({ where: { researchResultId: result1.id } })).toEqual(result1.evidence);
      const reportJob2 = await reportJobs.start(userId, caseId);
      expect(reportJob2).toMatchObject({ id: reportJob1.id, status: "PENDING" });
      const reportRun2 = await reportJobs.claimForRun(reportJob2.id);
      if (!reportRun2.claimed) throw new Error("Second report claim was not acquired.");
      expect(reportRun2.claim.researchResultId).toBe(result2.id);
      const v2 = await reports.complete(await prepareCompletion(reportRun2.claim));
      expect(v2).toMatchObject({ completed: true, version: 2 });
      const view = await reportJobs.getView(userId, caseId);
      expect(view.caseStatus).toBe("REPORT_COMPLETE");
      expect(view.versions.map(({ version }) => version).sort()).toEqual([1, 2]);
      expect(view.latestReport).toMatchObject({ id: v2.reportId, stale: false, caseProfileHash: hashIntakeProfile(profile2) });
      expect(view.latestReport!.claims.flatMap((claim) => claim.citations)[0]).toMatchObject({ chunkId: chunkIds[1], excerpt: content[1] });
      expect((await reportJobs.getReport(userId, caseId, v1.reportId)).claims.flatMap((claim) => claim.citations)).toEqual(oldCitations);

      // Fence a worker that prepared evidence just before another material edit.
      const pending = await reportJobs.regenerate(userId, caseId);
      const staleRun = await reportJobs.claimForRun(pending.id);
      if (!staleRun.claimed) throw new Error("Stale report claim was not acquired.");
      const staleCompletion = await prepareCompletion(staleRun.claim);
      await cases.updateProfileAndStatusOwned(userId, caseId, { ...profile2, desiredOutcome: "Revised synthetic remedy" }, "REPORT_COMPLETE", hashIntakeProfile(profile2));
      expect(await reports.complete({ ...staleCompletion, completedAt: new Date() })).toEqual({ completed: false });
      expect(await prisma.legalReport.count({ where: { caseId } })).toBe(2);
      expect((await cases.findOwnedById(userId, caseId))!.status).toBe("INTAKE");
      expect((await reportJobs.getReport(userId, caseId, v1.reportId)).claims.flatMap((claim) => claim.citations)).toEqual(oldCitations);
    } finally {
      try {
        // Explicitly clear NoAction references before cascading this fixture case.
        // Every deletion is constrained to this invocation's random fixture IDs.
        await prisma.$transaction(async (transaction) => {
          await transaction.reportCitation.deleteMany({ where: { claim: { report: { caseId, case: { userId } } } } });
          await transaction.reportAttemptEvidence.deleteMany({ where: { reportAttempt: { reportJob: { caseId, userId } } } });
          await transaction.case.deleteMany({ where: { id: caseId, userId } });
          await transaction.legalDocument.deleteMany({ where: { id: documentId, providerDocumentId } });
        }, { timeout: 60_000 });
      } finally {
        await prisma.$disconnect();
      }
    }
  }, 180_000);
});
