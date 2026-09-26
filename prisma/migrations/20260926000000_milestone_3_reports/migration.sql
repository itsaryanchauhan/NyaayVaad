ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'GENERATING_REPORT';
ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'REPORT_COMPLETE';
ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'REPORT_FAILED';

CREATE TYPE "ReportJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');
CREATE TYPE "ReportAttemptStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');
CREATE TYPE "ReportStage" AS ENUM (
  'QUEUED', 'EVIDENCE_PREPARATION', 'GENERATION', 'VERIFICATION', 'REPAIR', 'COMPLETED'
);
CREATE TYPE "ReportClaimBasis" AS ENUM ('CASE_PROFILE', 'LEGAL_AUTHORITY', 'SYNTHESIS');
CREATE TYPE "ReportVerificationStatus" AS ENUM (
  'SUPPORTED', 'PARTIALLY_SUPPORTED', 'UNSUPPORTED', 'INVALID_REFERENCE'
);
CREATE TYPE "ReportSectionKey" AS ENUM (
  'CASE_OVERVIEW', 'FACTS', 'LEGAL_ISSUES', 'APPLICABLE_LAW',
  'PRECEDENTS', 'ANALYSIS', 'NEXT_STEPS', 'LIMITATIONS'
);
CREATE TYPE "ReportBlockKind" AS ENUM ('PARAGRAPH', 'BULLET');

CREATE TABLE "ReportJob" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "status" "ReportJobStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "stage" "ReportStage" NOT NULL DEFAULT 'QUEUED',
  "errorCategory" TEXT,
  "errorMessage" TEXT,
  "leaseToken" UUID,
  "leaseExpiresAt" TIMESTAMPTZ(6),
  "startedAt" TIMESTAMPTZ(6),
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ReportJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportJob_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "ReportJob_lease_check" CHECK (
    ("status" = 'RUNNING' AND "leaseToken" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL)
    OR ("status" <> 'RUNNING')
  )
);

CREATE TABLE "ReportAttempt" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reportJobId" UUID NOT NULL,
  "researchResultId" UUID NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "status" "ReportAttemptStatus" NOT NULL DEFAULT 'RUNNING',
  "stage" "ReportStage" NOT NULL DEFAULT 'EVIDENCE_PREPARATION',
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "verificationModel" TEXT NOT NULL,
  "caseProfileHash" TEXT NOT NULL,
  "evidenceSnapshotHash" TEXT,
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "errorCategory" TEXT,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ReportAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportAttempt_number_check" CHECK ("attemptNumber" > 0),
  CONSTRAINT "ReportAttempt_token_check" CHECK (
    ("inputTokens" IS NULL OR "inputTokens" >= 0) AND
    ("outputTokens" IS NULL OR "outputTokens" >= 0)
  )
);

CREATE TABLE "ReportAttemptEvidence" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reportAttemptId" UUID NOT NULL,
  "researchEvidenceId" UUID NOT NULL,
  "evidenceKey" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "characterCount" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportAttemptEvidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportAttemptEvidence_position_check" CHECK ("position" >= 0),
  CONSTRAINT "ReportAttemptEvidence_characterCount_check" CHECK ("characterCount" > 0),
  CONSTRAINT "ReportAttemptEvidence_key_check" CHECK ("evidenceKey" ~ '^E[1-9][0-9]*$')
);

CREATE TABLE "LegalReport" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "researchResultId" UUID NOT NULL,
  "reportAttemptId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "isCurrent" BOOLEAN NOT NULL DEFAULT false,
  "title" TEXT NOT NULL,
  "caseProfileHash" TEXT NOT NULL,
  "evidenceSnapshotHash" TEXT NOT NULL,
  "promptVersion" TEXT NOT NULL,
  "rendererVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegalReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LegalReport_version_check" CHECK ("version" > 0)
);

CREATE TABLE "ReportSection" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reportId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "key" "ReportSectionKey" NOT NULL,
  "heading" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportSection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportSection_position_check" CHECK ("position" >= 0)
);

CREATE TABLE "ReportContentBlock" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sectionId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "kind" "ReportBlockKind" NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportContentBlock_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportContentBlock_position_check" CHECK ("position" >= 0)
);

CREATE TABLE "ReportClaim" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reportId" UUID NOT NULL,
  "providerClaimId" TEXT NOT NULL,
  "basis" "ReportClaimBasis" NOT NULL,
  "text" TEXT NOT NULL,
  "critical" BOOLEAN NOT NULL DEFAULT false,
  "profileFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "quoteText" TEXT,
  "quoteEvidenceKey" TEXT,
  "verificationStatus" "ReportVerificationStatus" NOT NULL,
  "verificationReason" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportClaim_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportClaim_quote_check" CHECK (
    ("quoteText" IS NULL AND "quoteEvidenceKey" IS NULL)
    OR ("quoteText" IS NOT NULL AND "quoteEvidenceKey" IS NOT NULL)
  )
);

CREATE TABLE "ReportBlockClaim" (
  "blockId" UUID NOT NULL,
  "claimId" UUID NOT NULL,
  CONSTRAINT "ReportBlockClaim_pkey" PRIMARY KEY ("blockId", "claimId")
);

CREATE TABLE "ReportCitation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "claimId" UUID NOT NULL,
  "reportAttemptId" UUID NOT NULL,
  "researchEvidenceId" UUID NOT NULL,
  "evidenceKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportCitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReportJob_caseId_key" ON "ReportJob"("caseId");
CREATE INDEX "ReportJob_userId_status_idx" ON "ReportJob"("userId", "status");
CREATE INDEX "ReportJob_status_leaseExpiresAt_idx" ON "ReportJob"("status", "leaseExpiresAt");
CREATE UNIQUE INDEX "ReportAttempt_reportJobId_attemptNumber_key" ON "ReportAttempt"("reportJobId", "attemptNumber");
CREATE INDEX "ReportAttempt_reportJobId_status_idx" ON "ReportAttempt"("reportJobId", "status");
CREATE INDEX "ReportAttempt_researchResultId_idx" ON "ReportAttempt"("researchResultId");
CREATE UNIQUE INDEX "ReportAttemptEvidence_reportAttemptId_evidenceKey_key" ON "ReportAttemptEvidence"("reportAttemptId", "evidenceKey");
CREATE UNIQUE INDEX "ReportAttemptEvidence_reportAttemptId_researchEvidenceId_key" ON "ReportAttemptEvidence"("reportAttemptId", "researchEvidenceId");
CREATE UNIQUE INDEX "ReportAttemptEvidence_reportAttemptId_position_key" ON "ReportAttemptEvidence"("reportAttemptId", "position");
CREATE INDEX "ReportAttemptEvidence_researchEvidenceId_idx" ON "ReportAttemptEvidence"("researchEvidenceId");
CREATE UNIQUE INDEX "LegalReport_reportAttemptId_key" ON "LegalReport"("reportAttemptId");
CREATE UNIQUE INDEX "LegalReport_caseId_version_key" ON "LegalReport"("caseId", "version");
CREATE UNIQUE INDEX "LegalReport_one_current_per_case" ON "LegalReport"("caseId") WHERE "isCurrent" = true;
CREATE INDEX "LegalReport_caseId_isCurrent_idx" ON "LegalReport"("caseId", "isCurrent");
CREATE INDEX "LegalReport_researchResultId_idx" ON "LegalReport"("researchResultId");
CREATE UNIQUE INDEX "ReportSection_reportId_position_key" ON "ReportSection"("reportId", "position");
CREATE UNIQUE INDEX "ReportSection_reportId_key_key" ON "ReportSection"("reportId", "key");
CREATE UNIQUE INDEX "ReportContentBlock_sectionId_position_key" ON "ReportContentBlock"("sectionId", "position");
CREATE UNIQUE INDEX "ReportClaim_reportId_providerClaimId_key" ON "ReportClaim"("reportId", "providerClaimId");
CREATE INDEX "ReportClaim_reportId_verificationStatus_idx" ON "ReportClaim"("reportId", "verificationStatus");
CREATE INDEX "ReportBlockClaim_claimId_idx" ON "ReportBlockClaim"("claimId");
CREATE UNIQUE INDEX "ReportCitation_claimId_researchEvidenceId_key" ON "ReportCitation"("claimId", "researchEvidenceId");
CREATE INDEX "ReportCitation_reportAttemptId_researchEvidenceId_idx" ON "ReportCitation"("reportAttemptId", "researchEvidenceId");

ALTER TABLE "ReportJob" ADD CONSTRAINT "ReportJob_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportAttempt" ADD CONSTRAINT "ReportAttempt_reportJobId_fkey"
  FOREIGN KEY ("reportJobId") REFERENCES "ReportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportAttempt" ADD CONSTRAINT "ReportAttempt_researchResultId_fkey"
  FOREIGN KEY ("researchResultId") REFERENCES "ResearchResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportAttemptEvidence" ADD CONSTRAINT "ReportAttemptEvidence_reportAttemptId_fkey"
  FOREIGN KEY ("reportAttemptId") REFERENCES "ReportAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportAttemptEvidence" ADD CONSTRAINT "ReportAttemptEvidence_researchEvidenceId_fkey"
  FOREIGN KEY ("researchEvidenceId") REFERENCES "ResearchEvidence"("id") ON DELETE NO ACTION ON UPDATE CASCADE
  DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "LegalReport" ADD CONSTRAINT "LegalReport_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LegalReport" ADD CONSTRAINT "LegalReport_researchResultId_fkey"
  FOREIGN KEY ("researchResultId") REFERENCES "ResearchResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LegalReport" ADD CONSTRAINT "LegalReport_reportAttemptId_fkey"
  FOREIGN KEY ("reportAttemptId") REFERENCES "ReportAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportSection" ADD CONSTRAINT "ReportSection_reportId_fkey"
  FOREIGN KEY ("reportId") REFERENCES "LegalReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportContentBlock" ADD CONSTRAINT "ReportContentBlock_sectionId_fkey"
  FOREIGN KEY ("sectionId") REFERENCES "ReportSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportClaim" ADD CONSTRAINT "ReportClaim_reportId_fkey"
  FOREIGN KEY ("reportId") REFERENCES "LegalReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportBlockClaim" ADD CONSTRAINT "ReportBlockClaim_blockId_fkey"
  FOREIGN KEY ("blockId") REFERENCES "ReportContentBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportBlockClaim" ADD CONSTRAINT "ReportBlockClaim_claimId_fkey"
  FOREIGN KEY ("claimId") REFERENCES "ReportClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCitation" ADD CONSTRAINT "ReportCitation_claimId_fkey"
  FOREIGN KEY ("claimId") REFERENCES "ReportClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCitation" ADD CONSTRAINT "ReportCitation_reportAttemptId_researchEvidenceId_fkey"
  FOREIGN KEY ("reportAttemptId", "researchEvidenceId")
  REFERENCES "ReportAttemptEvidence"("reportAttemptId", "researchEvidenceId") ON DELETE NO ACTION ON UPDATE CASCADE
  DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "ReportCitation" ADD CONSTRAINT "ReportCitation_researchEvidenceId_fkey"
  FOREIGN KEY ("researchEvidenceId") REFERENCES "ResearchEvidence"("id") ON DELETE NO ACTION ON UPDATE CASCADE
  DEFERRABLE INITIALLY DEFERRED;

-- Defence in depth for future direct Supabase access. Prisma repositories
-- continue to enforce ownership because the runtime role may use BYPASSRLS.
ALTER TABLE "ReportJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportAttempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportAttemptEvidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LegalReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportSection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportContentBlock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportClaim" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportBlockClaim" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportCitation" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "report_jobs_are_user_owned" ON "ReportJob"
  FOR ALL USING ("userId" = auth.uid()) WITH CHECK ("userId" = auth.uid());
CREATE POLICY "report_attempts_follow_job_owner" ON "ReportAttempt"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ReportJob" j WHERE j."id" = "reportJobId" AND j."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ReportJob" j WHERE j."id" = "reportJobId" AND j."userId" = auth.uid()
  ));
CREATE POLICY "report_attempt_evidence_follows_job_owner" ON "ReportAttemptEvidence"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ReportAttempt" a JOIN "ReportJob" j ON j."id" = a."reportJobId"
    WHERE a."id" = "reportAttemptId" AND j."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ReportAttempt" a JOIN "ReportJob" j ON j."id" = a."reportJobId"
    WHERE a."id" = "reportAttemptId" AND j."userId" = auth.uid()
  ));
CREATE POLICY "reports_follow_case_owner" ON "LegalReport"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "report_sections_follow_case_owner" ON "ReportSection"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "LegalReport" r JOIN "Case" c ON c."id" = r."caseId"
    WHERE r."id" = "reportId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "LegalReport" r JOIN "Case" c ON c."id" = r."caseId"
    WHERE r."id" = "reportId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "report_blocks_follow_case_owner" ON "ReportContentBlock"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ReportSection" s JOIN "LegalReport" r ON r."id" = s."reportId"
    JOIN "Case" c ON c."id" = r."caseId"
    WHERE s."id" = "sectionId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ReportSection" s JOIN "LegalReport" r ON r."id" = s."reportId"
    JOIN "Case" c ON c."id" = r."caseId"
    WHERE s."id" = "sectionId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "report_claims_follow_case_owner" ON "ReportClaim"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "LegalReport" r JOIN "Case" c ON c."id" = r."caseId"
    WHERE r."id" = "reportId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "LegalReport" r JOIN "Case" c ON c."id" = r."caseId"
    WHERE r."id" = "reportId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "report_block_claims_follow_case_owner" ON "ReportBlockClaim"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ReportContentBlock" b JOIN "ReportSection" s ON s."id" = b."sectionId"
    JOIN "LegalReport" r ON r."id" = s."reportId" JOIN "Case" c ON c."id" = r."caseId"
    WHERE b."id" = "blockId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ReportContentBlock" b JOIN "ReportSection" s ON s."id" = b."sectionId"
    JOIN "LegalReport" r ON r."id" = s."reportId" JOIN "Case" c ON c."id" = r."caseId"
    WHERE b."id" = "blockId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "report_citations_follow_case_owner" ON "ReportCitation"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ReportClaim" rc JOIN "LegalReport" r ON r."id" = rc."reportId"
    JOIN "Case" c ON c."id" = r."caseId"
    WHERE rc."id" = "claimId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ReportClaim" rc JOIN "LegalReport" r ON r."id" = rc."reportId"
    JOIN "Case" c ON c."id" = r."caseId"
    WHERE rc."id" = "claimId" AND c."userId" = auth.uid()
  ));
