ALTER TABLE "Message"
  ADD COLUMN "clientRequestId" TEXT,
  ADD COLUMN "inReplyToMessageId" UUID;

CREATE UNIQUE INDEX "Message_caseId_clientRequestId_key"
  ON "Message"("caseId", "clientRequestId");

CREATE UNIQUE INDEX "Message_inReplyToMessageId_key"
  ON "Message"("inReplyToMessageId");

ALTER TABLE "Message"
  ADD CONSTRAINT "Message_inReplyToMessageId_fkey"
  FOREIGN KEY ("inReplyToMessageId") REFERENCES "Message"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
