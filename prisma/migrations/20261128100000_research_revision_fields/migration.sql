-- Additive rollout: retain old uniqueness until the compatible application is deployed.
ALTER TABLE "ResearchResult" ADD COLUMN "researchAttemptId" UUID, ADD COLUMN "caseProfileHash" TEXT, ADD COLUMN "isCurrent" BOOLEAN NOT NULL DEFAULT true;
UPDATE "ResearchResult" r SET "researchAttemptId" = (SELECT a."id" FROM "ResearchAttempt" a WHERE a."researchJobId" = r."researchJobId" AND a."status" = 'COMPLETED' ORDER BY a."attemptNumber" DESC LIMIT 1);
UPDATE "ResearchResult" r SET "caseProfileHash" = (SELECT l."caseProfileHash" FROM "LegalReport" l WHERE l."researchResultId" = r."id" ORDER BY l."createdAt" DESC LIMIT 1);
UPDATE "ResearchResult" r SET "caseProfileHash" = p."confirmedHash" FROM "CaseProfile" p WHERE r."caseId" = p."caseId" AND r."caseProfileHash" IS NULL AND p."confirmedHash" IS NOT NULL;
CREATE UNIQUE INDEX "ResearchResult_researchAttemptId_key" ON "ResearchResult"("researchAttemptId");
CREATE INDEX "ResearchResult_caseId_isCurrent_idx" ON "ResearchResult"("caseId", "isCurrent");
CREATE INDEX "ResearchResult_researchJobId_idx" ON "ResearchResult"("researchJobId");
CREATE UNIQUE INDEX "ResearchResult_one_current_per_case" ON "ResearchResult"("caseId") WHERE "isCurrent" = true;
ALTER TABLE "ResearchResult" ADD CONSTRAINT "ResearchResult_researchAttemptId_fkey" FOREIGN KEY ("researchAttemptId") REFERENCES "ResearchAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
