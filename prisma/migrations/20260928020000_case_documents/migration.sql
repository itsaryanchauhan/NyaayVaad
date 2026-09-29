CREATE TABLE "CaseDocument" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "caseId" UUID NOT NULL,
  "originalName" TEXT NOT NULL,
  "mediaType" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "textHash" TEXT NOT NULL,
  "extractedText" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CaseDocument_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CaseDocument_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "MessageCaseDocument" (
  "messageId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "MessageCaseDocument_pkey" PRIMARY KEY ("messageId", "documentId"),
  CONSTRAINT "MessageCaseDocument_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MessageCaseDocument_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "CaseDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CaseDocument_caseId_textHash_key" ON "CaseDocument"("caseId", "textHash");
CREATE INDEX "CaseDocument_caseId_createdAt_idx" ON "CaseDocument"("caseId", "createdAt");
CREATE UNIQUE INDEX "MessageCaseDocument_messageId_position_key" ON "MessageCaseDocument"("messageId", "position");
CREATE INDEX "MessageCaseDocument_documentId_idx" ON "MessageCaseDocument"("documentId");

ALTER TABLE "CaseDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MessageCaseDocument" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "case_documents_follow_case_owner" ON "CaseDocument"
USING (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "CaseDocument"."caseId" AND c."userId" = auth.uid()::text))
WITH CHECK (EXISTS (SELECT 1 FROM "Case" c WHERE c."id" = "CaseDocument"."caseId" AND c."userId" = auth.uid()::text));

CREATE POLICY "message_documents_follow_case_owner" ON "MessageCaseDocument"
USING (EXISTS (
  SELECT 1 FROM "Message" m JOIN "Case" c ON c."id" = m."caseId"
  WHERE m."id" = "MessageCaseDocument"."messageId" AND c."userId" = auth.uid()::text
))
WITH CHECK (EXISTS (
  SELECT 1 FROM "Message" m JOIN "Case" c ON c."id" = m."caseId"
  WHERE m."id" = "MessageCaseDocument"."messageId" AND c."userId" = auth.uid()::text
));
