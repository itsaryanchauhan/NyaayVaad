CREATE EXTENSION IF NOT EXISTS vector;

ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'RESEARCHING';
ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'RESEARCH_COMPLETE';
ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'RESEARCH_FAILED';

CREATE TYPE "ResearchJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');
CREATE TYPE "ResearchAttemptStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');
CREATE TYPE "ResearchStage" AS ENUM (
  'QUEUED', 'QUERY_GENERATION', 'SEARCH', 'DOCUMENT_FETCH',
  'NORMALIZATION', 'EMBEDDING', 'RETRIEVAL', 'COMPLETED'
);
CREATE TYPE "LegalSourceProvider" AS ENUM ('INDIAN_KANOON');
CREATE TYPE "LegalDocumentVisibility" AS ENUM ('PUBLIC', 'RESTRICTED', 'UNKNOWN');
CREATE TYPE "LegalProceedingStatus" AS ENUM ('DECIDED', 'ONGOING', 'UNKNOWN');
CREATE TYPE "LegalDocumentIngestionStatus" AS ENUM ('DISCOVERED', 'INGESTED', 'FAILED');

CREATE TABLE "ResearchJob" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "status" "ResearchJobStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "stage" "ResearchStage" NOT NULL DEFAULT 'QUEUED',
  "errorCategory" TEXT,
  "errorMessage" TEXT,
  "leaseToken" UUID,
  "leaseExpiresAt" TIMESTAMPTZ(6),
  "startedAt" TIMESTAMPTZ(6),
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ResearchJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ResearchJob_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "ResearchJob_lease_check" CHECK (
    ("status" = 'RUNNING' AND "leaseToken" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL)
    OR ("status" <> 'RUNNING')
  )
);

CREATE TABLE "ResearchAttempt" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "researchJobId" UUID NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "status" "ResearchAttemptStatus" NOT NULL DEFAULT 'RUNNING',
  "stage" "ResearchStage" NOT NULL DEFAULT 'QUERY_GENERATION',
  "errorCategory" TEXT,
  "errorMessage" TEXT,
  "keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "statutes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ResearchAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ResearchAttempt_attemptNumber_check" CHECK ("attemptNumber" > 0)
);

CREATE TABLE "ResearchQuery" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "researchAttemptId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "query" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ResearchQuery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ResearchQuery_position_check" CHECK ("position" >= 0)
);

CREATE TABLE "LegalDocument" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sourceProvider" "LegalSourceProvider" NOT NULL,
  "providerDocumentId" TEXT NOT NULL,
  "canonicalUrl" TEXT NOT NULL,
  "visibility" "LegalDocumentVisibility" NOT NULL DEFAULT 'UNKNOWN',
  "proceedingStatus" "LegalProceedingStatus" NOT NULL DEFAULT 'UNKNOWN',
  "ingestionStatus" "LegalDocumentIngestionStatus" NOT NULL DEFAULT 'DISCOVERED',
  "title" TEXT NOT NULL,
  "court" TEXT,
  "decisionDate" DATE,
  "citation" TEXT,
  "caseNumber" TEXT,
  "judges" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "statutes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rawContent" TEXT,
  "normalizedContent" TEXT,
  "contentHash" TEXT,
  "ingestedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "LegalDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CaseLegalDocument" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "researchJobId" UUID NOT NULL,
  "selected" BOOLEAN NOT NULL DEFAULT false,
  "bestSearchRank" INTEGER,
  "matchedQueryCount" INTEGER NOT NULL DEFAULT 0,
  "retrievalScore" DOUBLE PRECISION,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "CaseLegalDocument_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CaseLegalDocument_rank_check" CHECK ("bestSearchRank" IS NULL OR "bestSearchRank" > 0),
  CONSTRAINT "CaseLegalDocument_match_check" CHECK ("matchedQueryCount" >= 0)
);

CREATE TABLE "ResearchQueryDocument" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "researchQueryId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "rank" INTEGER NOT NULL,
  "snippet" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ResearchQueryDocument_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ResearchQueryDocument_rank_check" CHECK ("rank" > 0)
);

CREATE TABLE "LegalDocumentChunk" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "documentId" UUID NOT NULL,
  "documentContentHash" TEXT NOT NULL,
  "chunkIndex" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "charStart" INTEGER NOT NULL,
  "charEnd" INTEGER NOT NULL,
  "paragraphStart" INTEGER NOT NULL,
  "paragraphEnd" INTEGER NOT NULL,
  "heading" TEXT,
  "embeddingModel" TEXT NOT NULL,
  "embedding" vector(384),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegalDocumentChunk_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LegalDocumentChunk_index_check" CHECK ("chunkIndex" >= 0),
  CONSTRAINT "LegalDocumentChunk_char_check" CHECK ("charStart" >= 0 AND "charEnd" > "charStart"),
  CONSTRAINT "LegalDocumentChunk_paragraph_check" CHECK (
    "paragraphStart" >= 0 AND "paragraphEnd" >= "paragraphStart"
  )
);

CREATE TABLE "ResearchResult" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "researchJobId" UUID NOT NULL,
  "caseId" UUID NOT NULL,
  "queryCount" INTEGER NOT NULL,
  "candidateDocumentCount" INTEGER NOT NULL,
  "selectedDocumentCount" INTEGER NOT NULL,
  "evidenceCount" INTEGER NOT NULL,
  "keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "statutes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "completedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ResearchResult_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ResearchResult_counts_check" CHECK (
    "queryCount" >= 0 AND "candidateDocumentCount" >= 0 AND
    "selectedDocumentCount" >= 0 AND "evidenceCount" >= 0
  )
);

CREATE TABLE "ResearchEvidence" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "researchResultId" UUID NOT NULL,
  "chunkId" UUID NOT NULL,
  "rank" INTEGER NOT NULL,
  "semanticScore" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ResearchEvidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ResearchEvidence_rank_check" CHECK ("rank" > 0),
  CONSTRAINT "ResearchEvidence_score_check" CHECK ("semanticScore" >= -1 AND "semanticScore" <= 1)
);

CREATE UNIQUE INDEX "ResearchJob_caseId_key" ON "ResearchJob"("caseId");
CREATE INDEX "ResearchJob_userId_status_idx" ON "ResearchJob"("userId", "status");
CREATE INDEX "ResearchJob_status_leaseExpiresAt_idx" ON "ResearchJob"("status", "leaseExpiresAt");
CREATE UNIQUE INDEX "ResearchAttempt_researchJobId_attemptNumber_key" ON "ResearchAttempt"("researchJobId", "attemptNumber");
CREATE INDEX "ResearchAttempt_researchJobId_status_idx" ON "ResearchAttempt"("researchJobId", "status");
CREATE UNIQUE INDEX "ResearchQuery_researchAttemptId_position_key" ON "ResearchQuery"("researchAttemptId", "position");
CREATE INDEX "ResearchQuery_researchAttemptId_idx" ON "ResearchQuery"("researchAttemptId");
CREATE UNIQUE INDEX "LegalDocument_sourceProvider_providerDocumentId_key" ON "LegalDocument"("sourceProvider", "providerDocumentId");
CREATE INDEX "LegalDocument_contentHash_idx" ON "LegalDocument"("contentHash");
CREATE INDEX "LegalDocument_visibility_ingestionStatus_idx" ON "LegalDocument"("visibility", "ingestionStatus");
CREATE UNIQUE INDEX "CaseLegalDocument_caseId_documentId_key" ON "CaseLegalDocument"("caseId", "documentId");
CREATE INDEX "CaseLegalDocument_researchJobId_selected_idx" ON "CaseLegalDocument"("researchJobId", "selected");
CREATE INDEX "CaseLegalDocument_documentId_idx" ON "CaseLegalDocument"("documentId");
CREATE UNIQUE INDEX "ResearchQueryDocument_researchQueryId_documentId_key" ON "ResearchQueryDocument"("researchQueryId", "documentId");
CREATE INDEX "ResearchQueryDocument_documentId_idx" ON "ResearchQueryDocument"("documentId");
CREATE UNIQUE INDEX "LegalDocumentChunk_documentId_documentContentHash_chunkIndex_key"
  ON "LegalDocumentChunk"("documentId", "documentContentHash", "chunkIndex");
CREATE UNIQUE INDEX "LegalDocumentChunk_documentId_documentContentHash_contentHash_key"
  ON "LegalDocumentChunk"("documentId", "documentContentHash", "contentHash");
CREATE INDEX "LegalDocumentChunk_documentId_active_idx" ON "LegalDocumentChunk"("documentId", "active");
CREATE UNIQUE INDEX "ResearchResult_researchJobId_key" ON "ResearchResult"("researchJobId");
CREATE UNIQUE INDEX "ResearchResult_caseId_key" ON "ResearchResult"("caseId");
CREATE UNIQUE INDEX "ResearchEvidence_researchResultId_chunkId_key" ON "ResearchEvidence"("researchResultId", "chunkId");
CREATE UNIQUE INDEX "ResearchEvidence_researchResultId_rank_key" ON "ResearchEvidence"("researchResultId", "rank");
CREATE INDEX "ResearchEvidence_chunkId_idx" ON "ResearchEvidence"("chunkId");

ALTER TABLE "ResearchJob" ADD CONSTRAINT "ResearchJob_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchAttempt" ADD CONSTRAINT "ResearchAttempt_researchJobId_fkey"
  FOREIGN KEY ("researchJobId") REFERENCES "ResearchJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchQuery" ADD CONSTRAINT "ResearchQuery_researchAttemptId_fkey"
  FOREIGN KEY ("researchAttemptId") REFERENCES "ResearchAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CaseLegalDocument" ADD CONSTRAINT "CaseLegalDocument_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CaseLegalDocument" ADD CONSTRAINT "CaseLegalDocument_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "LegalDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CaseLegalDocument" ADD CONSTRAINT "CaseLegalDocument_researchJobId_fkey"
  FOREIGN KEY ("researchJobId") REFERENCES "ResearchJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchQueryDocument" ADD CONSTRAINT "ResearchQueryDocument_researchQueryId_fkey"
  FOREIGN KEY ("researchQueryId") REFERENCES "ResearchQuery"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchQueryDocument" ADD CONSTRAINT "ResearchQueryDocument_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "LegalDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LegalDocumentChunk" ADD CONSTRAINT "LegalDocumentChunk_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "LegalDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchResult" ADD CONSTRAINT "ResearchResult_researchJobId_fkey"
  FOREIGN KEY ("researchJobId") REFERENCES "ResearchJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchResult" ADD CONSTRAINT "ResearchResult_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchEvidence" ADD CONSTRAINT "ResearchEvidence_researchResultId_fkey"
  FOREIGN KEY ("researchResultId") REFERENCES "ResearchResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResearchEvidence" ADD CONSTRAINT "ResearchEvidence_chunkId_fkey"
  FOREIGN KEY ("chunkId") REFERENCES "LegalDocumentChunk"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma application roles may use BYPASSRLS. These policies are defence in
-- depth for future direct Supabase Data API access; server repositories still
-- enforce ownership independently.
ALTER TABLE "ResearchJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResearchAttempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResearchQuery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CaseLegalDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResearchQueryDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResearchResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResearchEvidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LegalDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LegalDocumentChunk" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "research_jobs_are_user_owned" ON "ResearchJob"
  FOR ALL USING ("userId" = auth.uid()) WITH CHECK ("userId" = auth.uid());
CREATE POLICY "research_attempts_follow_job_owner" ON "ResearchAttempt"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ResearchJob" j WHERE j."id" = "researchJobId" AND j."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ResearchJob" j WHERE j."id" = "researchJobId" AND j."userId" = auth.uid()
  ));
CREATE POLICY "research_queries_follow_job_owner" ON "ResearchQuery"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ResearchAttempt" a JOIN "ResearchJob" j ON j."id" = a."researchJobId"
    WHERE a."id" = "researchAttemptId" AND j."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ResearchAttempt" a JOIN "ResearchJob" j ON j."id" = a."researchJobId"
    WHERE a."id" = "researchAttemptId" AND j."userId" = auth.uid()
  ));
CREATE POLICY "case_legal_documents_follow_case_owner" ON "CaseLegalDocument"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "query_documents_follow_job_owner" ON "ResearchQueryDocument"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ResearchQuery" q
    JOIN "ResearchAttempt" a ON a."id" = q."researchAttemptId"
    JOIN "ResearchJob" j ON j."id" = a."researchJobId"
    WHERE q."id" = "researchQueryId" AND j."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ResearchQuery" q
    JOIN "ResearchAttempt" a ON a."id" = q."researchAttemptId"
    JOIN "ResearchJob" j ON j."id" = a."researchJobId"
    WHERE q."id" = "researchQueryId" AND j."userId" = auth.uid()
  ));
CREATE POLICY "research_results_follow_case_owner" ON "ResearchResult"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()
  ));
CREATE POLICY "research_evidence_follows_case_owner" ON "ResearchEvidence"
  FOR ALL USING (EXISTS (
    SELECT 1 FROM "ResearchResult" r JOIN "Case" c ON c."id" = r."caseId"
    WHERE r."id" = "researchResultId" AND c."userId" = auth.uid()
  )) WITH CHECK (EXISTS (
    SELECT 1 FROM "ResearchResult" r JOIN "Case" c ON c."id" = r."caseId"
    WHERE r."id" = "researchResultId" AND c."userId" = auth.uid()
  ));

-- No authenticated policies are created for the shared LegalDocument and
-- LegalDocumentChunk corpus. Direct client access is default-deny; owned case
-- services join through CaseLegalDocument on the server.
