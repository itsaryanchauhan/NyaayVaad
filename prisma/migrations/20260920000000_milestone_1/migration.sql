CREATE TYPE "CaseStatus" AS ENUM ('INTAKE', 'READY_FOR_RESEARCH');
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT');

CREATE TABLE "Profile" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "onboardingDone" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Case" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "status" "CaseStatus" NOT NULL DEFAULT 'INTAKE',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "Case_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CaseProfile" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "issue" TEXT,
  "jurisdiction" TEXT,
  "facts" TEXT,
  "desiredOutcome" TEXT,
  "issueConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "jurisdictionConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "factsConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "desiredOutcomeConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "completenessScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "CaseProfile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CaseProfile_confidences_check" CHECK (
    "issueConfidence" BETWEEN 0 AND 1 AND
    "jurisdictionConfidence" BETWEEN 0 AND 1 AND
    "factsConfidence" BETWEEN 0 AND 1 AND
    "desiredOutcomeConfidence" BETWEEN 0 AND 1 AND
    "completenessScore" BETWEEN 0 AND 1
  )
);

CREATE TABLE "Message" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "role" "MessageRole" NOT NULL,
  "content" TEXT NOT NULL,
  "provider" TEXT,
  "model" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConversationSummary" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "summary" TEXT NOT NULL,
  "summarizedUntilMessageId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "ConversationSummary_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Profile_userId_key" ON "Profile"("userId");
CREATE INDEX "Profile_userId_idx" ON "Profile"("userId");
CREATE INDEX "Case_userId_updatedAt_idx" ON "Case"("userId", "updatedAt");
CREATE UNIQUE INDEX "CaseProfile_caseId_key" ON "CaseProfile"("caseId");
CREATE INDEX "Message_caseId_createdAt_id_idx" ON "Message"("caseId", "createdAt", "id");
CREATE UNIQUE INDEX "ConversationSummary_caseId_key" ON "ConversationSummary"("caseId");
CREATE INDEX "ConversationSummary_summarizedUntilMessageId_idx" ON "ConversationSummary"("summarizedUntilMessageId");

ALTER TABLE "CaseProfile"
  ADD CONSTRAINT "CaseProfile_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Message"
  ADD CONSTRAINT "Message_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConversationSummary"
  ADD CONSTRAINT "ConversationSummary_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConversationSummary"
  ADD CONSTRAINT "ConversationSummary_summarizedUntilMessageId_fkey"
  FOREIGN KEY ("summarizedUntilMessageId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Defence in depth for future direct Supabase Data API access. The Prisma
-- application role recommended by Supabase commonly has BYPASSRLS; application
-- services therefore enforce ownership independently and do not rely on these.
ALTER TABLE "Profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Case" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CaseProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConversationSummary" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_are_user_owned" ON "Profile"
  FOR ALL USING ("userId" = auth.uid()) WITH CHECK ("userId" = auth.uid());
CREATE POLICY "cases_are_user_owned" ON "Case"
  FOR ALL USING ("userId" = auth.uid()) WITH CHECK ("userId" = auth.uid());
CREATE POLICY "case_profiles_follow_case_owner" ON "CaseProfile"
  FOR ALL USING (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()));
CREATE POLICY "messages_follow_case_owner" ON "Message"
  FOR ALL USING (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()));
CREATE POLICY "summaries_follow_case_owner" ON "ConversationSummary"
  FOR ALL USING (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "caseId" AND c."userId" = auth.uid()));
